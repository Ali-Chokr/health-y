import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, errorOf, type TestDb } from './support/db'

let db: TestDb
let patient: string
let clinicOwner: string
let pharmacist: string
let stranger: string
let clinic: string
let pharmacy: string
let otherClinic: string // a partner the patient never asked
let prescription: string
let confirmation: string

const one = async <T = Record<string, unknown>>(userId: string | null, sql: string, params: unknown[] = []) =>
  (await db.as(userId, () => db.query(sql, params)))[0] as T
const fails = (userId: string | null, sql: string, params: unknown[] = []) => db.as(userId, () => errorOf(db.query(sql, params)))
const kinds = async (userId: string) =>
  (await db.query<{ kind: string }>(`select kind from public.notifications where user_id = $1 order by created_at`, [userId])).map((r) => r.kind)

beforeAll(async () => {
  db = await createTestDb({ seeds: ['seed.sql', 'synthetic_directory.sql'] })
  patient = await db.createUser('patient@example.com')
  clinicOwner = await db.createUser('clinic@example.com')
  pharmacist = await db.createUser('pharmacist@example.com')
  stranger = await db.createUser('stranger@example.com')

  const pick = async (sql: string) => (await db.query<{ id: string }>(sql))[0]!.id
  clinic = await pick(`select id from public.providers where is_partner and type <> 'pharmacy' order by name limit 1`)
  otherClinic = await pick(`select id from public.providers where is_partner and type <> 'pharmacy' order by name desc limit 1`)
  pharmacy = await pick(`select id from public.providers where is_partner and type = 'pharmacy' order by name limit 1`)
  await db.query(`update public.providers set offers_delivery = true where id = $1`, [pharmacy])
  await db.query(`insert into public.provider_members (provider_id, user_id, role) values ($1, $2, 'owner'), ($3, $4, 'owner')`, [
    clinic,
    clinicOwner,
    pharmacy,
    pharmacist,
  ])

  prescription = (
    await one<{ id: string }>(
      patient,
      `insert into public.prescriptions (user_id, medication_name, dosage, frequency, start_date, dose_times, supply_end_date)
       values ($1, 'Metformin', '500', 'twice a day', current_date - 30, '{08:00,20:00}', current_date + 20) returning id`,
      [patient],
    )
  ).id
})

afterAll(() => db.close())

describe('confirmed prescriptions', () => {
  it("patients can't mark their own prescription as confirmed", async () => {
    expect(await fails(patient, `update public.prescriptions set source = 'partner_confirmed' where id = $1`, [prescription])).toMatch(/permission denied/)
    expect(
      await fails(patient, `insert into public.prescriptions (user_id, medication_name, dosage, frequency, start_date, source) values ($1, 'X', '1', 'x', current_date, 'partner_confirmed')`, [
        patient,
      ]),
    ).toMatch(/permission denied/)
  })

  it("self-entered prescriptions can't be renewed or ordered", async () => {
    expect(await fails(patient, `select public.request_renewal($1, $2)`, [prescription, clinic])).toMatch(/only confirmed prescriptions/)
    expect(await fails(patient, `select public.place_medication_order($1, $2, 'pickup')`, [prescription, pharmacy])).toMatch(/only active, confirmed/)
  })
})

describe('asking a clinic to confirm', () => {
  it('records consent and a pending request; once at a time; partners only', async () => {
    confirmation = (await one<{ id: string }>(patient, `select public.request_prescription_confirmation($1, $2) as id`, [prescription, clinic])).id
    expect(await db.as(patient, () => db.query(`select scope from public.consents where provider_id = $1`, [clinic]))).toEqual([{ scope: 'prescriptions' }])
    expect(await fails(patient, `select public.request_prescription_confirmation($1, $2)`, [prescription, clinic])).toMatch(/duplicate/)
    const notPartner = (await db.query<{ id: string }>(`select id from public.providers where not is_partner limit 1`))[0]!.id
    expect(await fails(patient, `select public.request_prescription_confirmation($1, $2)`, [prescription, notPartner])).toMatch(/does not use Health-y/)
    expect(await fails(stranger, `select public.request_prescription_confirmation($1, $2)`, [prescription, clinic])).toMatch(/prescription not found/)
    expect(await kinds(clinicOwner)).toEqual(['portal_confirmation_requested'])
  })

  it('only that clinic sees the request, with the details the patient shared', async () => {
    const rows = await db.as(clinicOwner, () => db.query(`select kind, status, patient_email, medication_name, dosage from public.portal_list_requests($1)`, [clinic]))
    expect(rows).toEqual([{ kind: 'confirmation', status: 'pending', patient_email: 'patient@example.com', medication_name: 'Metformin', dosage: '500' }])
    expect(await fails(stranger, `select * from public.portal_list_requests($1)`, [clinic])).toMatch(/not allowed/)
    expect(await db.as(clinicOwner, () => db.query(`select id from public.prescriptions`))).toEqual([])
  })

  it('the clinic confirms; the prescription becomes partner_confirmed, audited and notified', async () => {
    await db.as(clinicOwner, () => db.query(`select public.portal_respond_confirmation($1, true, 'Vu en clinique', '180 comprimés', current_date + 10)`, [confirmation]))
    const [rx] = await db.query(`select source, prescriber_provider_id, quantity, supply_end_date = current_date + 10 as supply from public.prescriptions where id = $1`, [prescription])
    expect(rx).toEqual({ source: 'partner_confirmed', prescriber_provider_id: clinic, quantity: '180 comprimés', supply: true })
    expect((await kinds(patient)).at(-1)).toBe('confirmation_approved')
    expect(await db.as(patient, () => db.query(`select action from public.audit_log where action = 'prescription.confirmed'`))).toHaveLength(1)
    expect(await fails(clinicOwner, `select public.portal_respond_confirmation($1, false)`, [confirmation])).toMatch(/already confirmed/)
  })
})

describe('renewals', () => {
  let renewal: string

  it('a patient asks the prescriber; one pending request at a time', async () => {
    renewal = (await one<{ id: string }>(patient, `select public.request_renewal($1) as id`, [prescription])).id
    expect(await fails(patient, `select public.request_renewal($1)`, [prescription])).toMatch(/duplicate/)
    expect(await fails(patient, `select public.request_renewal($1, $2)`, [prescription, otherClinic])).toMatch(/prescriber or a pharmacy/)
  })

  it('renewing needs a future supply end date, then extends the prescription', async () => {
    expect(await fails(clinicOwner, `select public.portal_respond_renewal($1, 'renew')`, [renewal])).toMatch(/future supply end date/)
    await db.as(clinicOwner, () => db.query(`select public.portal_respond_renewal($1, 'renew', null, current_date + 90)`, [renewal]))
    expect(await db.query(`select supply_end_date = current_date + 90 as extended from public.prescriptions where id = $1`, [prescription])).toEqual([{ extended: true }])
    expect((await kinds(patient)).at(-1)).toBe('renewal_renewed')
  })

  it('a partner pharmacy can also receive a renewal request', async () => {
    const id = (await one<{ id: string }>(patient, `select public.request_renewal($1, $2) as id`, [prescription, pharmacy])).id
    await db.as(pharmacist, () => db.query(`select public.portal_respond_renewal($1, 'appointment_needed', 'Voyez votre médecin')`, [id]))
    expect((await kinds(patient)).at(-1)).toBe('renewal_appointment_needed')
  })

  it('with renewal alerts on, a supply running low asks the prescriber automatically, once', async () => {
    await db.as(patient, () => db.query(`select public.set_renewal_alerts($1, true)`, [clinic]))
    await db.query(`update public.prescriptions set supply_end_date = current_date + 3 where id = $1`, [prescription])
    await db.query(`select private.run_supply_alerts()`)
    await db.query(`select private.run_supply_alerts()`)
    const automatic = await db.query(`select origin, status from public.renewal_requests where prescription_id = $1 and origin = 'automatic'`, [prescription])
    expect(automatic).toEqual([{ origin: 'automatic', status: 'pending' }])
    expect((await kinds(clinicOwner)).filter((k) => k === 'portal_renewal_requested')).toHaveLength(2)
  })

  it('the patient can cancel a pending request: only their own, only while pending', async () => {
    const [{ id }] = await db.query<{ id: string }>(
      `select id from public.renewal_requests where prescription_id = $1 and status = 'pending'`,
      [prescription],
    )
    expect(await fails(stranger, `select public.cancel_renewal_request($1)`, [id])).toMatch(/request not found/)
    expect(await fails(clinicOwner, `select public.cancel_renewal_request($1)`, [id])).toMatch(/request not found/)
    expect(await fails(null, `select public.cancel_renewal_request($1)`, [id])).toMatch(/permission denied/)

    await db.as(patient, () => db.query(`select public.cancel_renewal_request($1)`, [id]))
    expect(await db.query(`select status from public.renewal_requests where id = $1`, [id])).toEqual([{ status: 'cancelled' }])
    expect(await db.as(patient, () => db.query(`select action from public.audit_log where action = 'renewal.cancelled'`))).toHaveLength(1)
    expect(await fails(patient, `select public.cancel_renewal_request($1)`, [id])).toMatch(/already cancelled/)

    // The clinic still sees it, as cancelled, and can no longer answer it.
    const listed = await db.as(clinicOwner, () => db.query(`select status from public.portal_list_requests($1) where id = $2`, [clinic, id]))
    expect(listed).toEqual([{ status: 'cancelled' }])
    expect(await fails(clinicOwner, `select public.portal_respond_renewal($1, 'renew', null, current_date + 30)`, [id])).toMatch(/already cancelled/)
  })

  it("after a cancel or a decline, the daily job doesn't ask again until the next low-supply period", async () => {
    const pending = async () =>
      (await db.query<{ id: string }>(`select id from public.renewal_requests where prescription_id = $1 and status = 'pending'`, [prescription])).map((r) => r.id)

    await db.query(`select private.run_supply_alerts()`)
    expect(await pending()).toEqual([]) // cancelled by the patient this period

    // A later period: the supply was extended, then runs low again.
    await db.query(`update public.renewal_requests set created_at = now() - interval '60 days' where prescription_id = $1`, [prescription])
    await db.query(`select private.run_supply_alerts()`)
    const [next] = await pending()
    expect(next).toBeDefined()

    await db.as(clinicOwner, () => db.query(`select public.portal_respond_renewal($1, 'decline', 'Rendez-vous requis')`, [next]))
    await db.query(`select private.run_supply_alerts()`)
    expect(await pending()).toEqual([]) // declined this period: not asked again
  })
})

describe('cancelling a confirmation request', () => {
  it('the patient can cancel it while the clinic has not answered, then ask again', async () => {
    const rx = (
      await one<{ id: string }>(
        patient,
        `insert into public.prescriptions (user_id, medication_name, dosage, frequency, start_date, dose_times)
         values ($1, 'Atorvastatin', '20', 'daily', current_date - 10, '{21:00}') returning id`,
        [patient],
      )
    ).id
    const request = (await one<{ id: string }>(patient, `select public.request_prescription_confirmation($1, $2) as id`, [rx, clinic])).id
    expect(await fails(stranger, `select public.cancel_confirmation_request($1)`, [request])).toMatch(/request not found/)

    await db.as(patient, () => db.query(`select public.cancel_confirmation_request($1)`, [request]))
    expect(await db.query(`select status from public.prescription_confirmations where id = $1`, [request])).toEqual([{ status: 'cancelled' }])
    expect(await fails(clinicOwner, `select public.portal_respond_confirmation($1, true)`, [request])).toMatch(/already cancelled/)
    expect(await fails(patient, `select public.cancel_confirmation_request($1)`, [request])).toMatch(/already cancelled/)

    // A new request can be sent afterwards (only one pending at a time).
    const again = (await one<{ id: string }>(patient, `select public.request_prescription_confirmation($1, $2) as id`, [rx, clinic])).id
    expect(again).not.toBe(request)
    await db.query(`delete from public.prescriptions where id = $1`, [rx])
  })
})

describe('pharmacy orders', () => {
  let order: string

  it('only from a partner pharmacy, with an address for delivery', async () => {
    expect(await fails(patient, `select public.place_medication_order($1, $2, 'pickup')`, [prescription, clinic])).toMatch(/pharmacy does not use Health-y/)
    expect(await fails(patient, `select public.place_medication_order($1, $2, 'delivery', '  ')`, [prescription, pharmacy])).toMatch(/address required/)
    order = (await one<{ id: string }>(patient, `select public.place_medication_order($1, $2, 'pickup') as id`, [prescription, pharmacy])).id
    expect(await fails(patient, `select public.place_medication_order($1, $2, 'pickup')`, [prescription, pharmacy])).toMatch(/duplicate/)
    expect((await kinds(pharmacist)).at(-1)).toBe('portal_order_placed')
  })

  it('the pharmacy moves it through the valid steps only, notifying the patient', async () => {
    expect(await fails(pharmacist, `select public.portal_update_order($1, 'ready')`, [order])).toMatch(/cannot ready an order that is pending/)
    await db.as(pharmacist, () => db.query(`select public.portal_update_order($1, 'accept')`, [order]))
    expect(await fails(pharmacist, `select public.portal_update_order($1, 'out_for_delivery')`, [order])).toMatch(/\(pickup\)/)
    await db.as(pharmacist, () => db.query(`select public.portal_update_order($1, 'ready')`, [order]))
    await db.as(pharmacist, () => db.query(`select public.portal_update_order($1, 'complete')`, [order]))
    expect((await kinds(patient)).slice(-3)).toEqual(['order_accepted', 'order_ready_for_pickup', 'order_completed'])
    expect(await fails(stranger, `select public.portal_update_order($1, 'complete')`, [order])).toMatch(/not allowed/)
    expect(await fails(patient, `select public.cancel_medication_order($1)`, [order])).toMatch(/already completed/)
  })

  it('keeps a delivery address only while the order is in progress', async () => {
    const delivery = (await one<{ id: string }>(patient, `select public.place_medication_order($1, $2, 'delivery', '123 rue Démo, Montréal') as id`, [prescription, pharmacy])).id
    const listed = await db.as(pharmacist, () => db.query(`select delivery_address from public.portal_list_orders($1) where id = $2`, [pharmacy, delivery]))
    expect(listed).toEqual([{ delivery_address: '123 rue Démo, Montréal' }])
    await db.as(pharmacist, () => db.query(`select public.portal_update_order($1, 'reject', 'Rupture de stock')`, [delivery]))
    expect(await db.query(`select status, delivery_address from public.medication_orders where id = $1`, [delivery])).toEqual([{ status: 'rejected', delivery_address: null }])
  })

  it('patients can cancel a pending order', async () => {
    const id = (await one<{ id: string }>(patient, `select public.place_medication_order($1, $2, 'pickup') as id`, [prescription, pharmacy])).id
    await db.as(patient, () => db.query(`select public.cancel_medication_order($1)`, [id]))
    expect(await db.query(`select status from public.medication_orders where id = $1`, [id])).toEqual([{ status: 'cancelled' }])
  })
})

describe('withdrawing consent', () => {
  it("cancels pending requests and hides the patient's data from the clinic", async () => {
    const pendingRenewal = (await one<{ id: string }>(patient, `select public.request_renewal($1) as id`, [prescription])).id
    await db.as(patient, () => db.query(`select public.revoke_consents($1)`, [clinic]))
    expect(await db.query(`select status from public.renewal_requests where id = $1`, [pendingRenewal])).toEqual([{ status: 'cancelled' }])
    expect(await db.as(clinicOwner, () => db.query(`select id from public.portal_list_requests($1)`, [clinic]))).toEqual([])
  })
})

describe('editing a confirmed prescription', () => {
  it('removes the confirmation when the patient changes the dose; other edits keep it', async () => {
    await db.as(patient, () => db.query(`update public.prescriptions set supply_end_date = current_date + 40 where id = $1`, [prescription]))
    expect(await db.query(`select source from public.prescriptions where id = $1`, [prescription])).toEqual([{ source: 'partner_confirmed' }])
    await db.as(patient, () => db.query(`update public.prescriptions set dosage = '1000' where id = $1`, [prescription]))
    expect(await db.query(`select source, confirmed_at from public.prescriptions where id = $1`, [prescription])).toEqual([{ source: 'self_entered', confirmed_at: null }])
  })
})
