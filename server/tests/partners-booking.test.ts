import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, errorOf, type TestDb } from './support/db'

let db: TestDb
let admin: string
let owner: string
let patient: string
let otherPatient: string
let stranger: string
let clinic: string // claimed during the tests
let clinicService: string
let slotA: string
let slotB: string
let appointment: string

const one = async <T = Record<string, unknown>>(userId: string | null, sql: string, params: unknown[] = []) =>
  (await db.as(userId, () => db.query(sql, params)))[0] as T

beforeAll(async () => {
  db = await createTestDb({ seeds: ['seed.sql', 'synthetic_directory.sql', 'synthetic_slots.sql'] })
  admin = await db.createUser('admin@example.com')
  owner = await db.createUser('owner@example.com')
  patient = await db.createUser('patient@example.com')
  otherPatient = await db.createUser('other@example.com')
  stranger = await db.createUser('stranger@example.com')
  await db.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [admin])
  const [row] = await db.query<{ id: string; code: string }>(`
    select p.id, s.specialty_code as code from public.providers p join public.provider_services s on s.provider_id = p.id
    where not p.is_partner and p.type = 'clinic' and s.specialty_code = 'physiotherapy' order by p.name limit 1`)
  clinic = row!.id
  clinicService = row!.code
})

afterAll(() => db.close())

describe('claiming a listing', () => {
  let claim: string

  it('a signed-in person can ask to manage a listing, once at a time', async () => {
    claim = (await one<{ id: string }>(owner, `select public.submit_partner_claim($1, 'Dre Test', 'Physiothérapeute, propriétaire', 'OPPQ', '12345') as id`, [clinic])).id
    expect(await db.as(owner, () => errorOf(db.query(`select public.submit_partner_claim($1, 'Dre Test', 'Owner')`, [clinic])))).toMatch(/duplicate/)
    expect(await db.as(null, () => errorOf(db.query(`select public.submit_partner_claim($1, 'X', 'Y')`, [clinic])))).toMatch(/permission denied/)
  })

  it('only the claimant and admins see the claim', async () => {
    expect(await db.as(owner, () => db.query(`select id from public.partner_claims`))).toEqual([{ id: claim }])
    expect(await db.as(stranger, () => db.query(`select id from public.partner_claims`))).toEqual([])
    expect(await db.as(admin, () => db.query(`select id from public.partner_claims`))).toEqual([{ id: claim }])
  })

  it('only admins approve; approval makes the claimant owner and the listing a partner', async () => {
    expect(await db.as(owner, () => errorOf(db.query(`select public.review_partner_claim($1, true)`, [claim])))).toMatch(/not allowed/)
    await db.as(admin, () => db.query(`select public.review_partner_claim($1, true, 'Checked on the OPPQ register')`, [claim]))

    expect(await db.query(`select role from public.provider_members where provider_id = $1 and user_id = $2`, [clinic, owner])).toEqual([{ role: 'owner' }])
    expect(await db.query(`select is_partner from public.providers where id = $1`, [clinic])).toEqual([{ is_partner: true }])
    expect(await db.query(`select kind from public.notifications where user_id = $1`, [owner])).toEqual([{ kind: 'claim_approved' }])
    expect((await one<{ s: { portal_provider_count: number } }>(owner, `select public.get_my_account_summary() as s`)).s.portal_provider_count).toBe(1)
    expect(await db.as(admin, () => errorOf(db.query(`select public.review_partner_claim($1, false)`, [claim])))).toMatch(/already approved/)
  })
})

describe('partner portal', () => {
  it('members update their listing; others are refused; changes are audited', async () => {
    await db.as(owner, () =>
      db.query(`select public.portal_update_listing($1, '514-555-0199', null, null, null, '{fr,en}', true, 'Physio de démo', 'Demo physio', true, false)`, [clinic]),
    )
    expect(await db.query(`select phone, booking_enabled, languages from public.providers where id = $1`, [clinic])).toEqual([
      { phone: '514-555-0199', booking_enabled: true, languages: ['fr', 'en'] },
    ])
    expect(
      await db.as(stranger, () => errorOf(db.query(`select public.portal_update_listing($1, null, null, null, null, '{fr}', null, null, null, true, false)`, [clinic]))),
    ).toMatch(/not allowed/)
    expect(await db.query(`select action from public.audit_log where entity_id = $1 and action = 'provider.listing_updated'`, [clinic])).toHaveLength(1)
  })

  it('members set opening hours and service details', async () => {
    await db.as(owner, () => db.query(`select public.portal_set_hours($1, '[{"weekday":1,"opens":"09:00","closes":"17:00"}]')`, [clinic]))
    expect(await db.query(`select weekday, opens::text from public.opening_hours where provider_id = $1`, [clinic])).toEqual([{ weekday: 1, opens: '09:00:00' }])

    await db.as(owner, () =>
      db.query(`select public.portal_update_service($1, $2, true, 9500, 3, '  Évaluation de 60 minutes.  ', '')`, [clinic, clinicService]),
    )
    expect(
      await db.query(
        `select accepting_new_patients, price_from_cents, wait_days, description_fr, description_en from public.provider_services where provider_id = $1 and specialty_code = $2`,
        [clinic, clinicService],
      ),
    ).toEqual([{ accepting_new_patients: true, price_from_cents: 9500, wait_days: 3, description_fr: 'Évaluation de 60 minutes.', description_en: null }])

    // The page shows it, with the general description of that kind of care.
    const [{ page }] = await db.as(null, () =>
      db.query<{ page: { services: Record<string, unknown>[] } }>(`select public.get_provider($1) as page`, [clinic]),
    )
    expect(page.services.find((s) => s.code === clinicService)).toMatchObject({
      description_fr: 'Évaluation de 60 minutes.',
      description_en: null,
      specialty_description_fr: expect.any(String),
      specialty_description_en: expect.any(String),
    })

    const tooLong = 'x'.repeat(1001)
    expect(
      await db.as(owner, () => errorOf(db.query(`select public.portal_update_service($1, $2, true, 9500, 3, $3, null)`, [clinic, clinicService, tooLong]))),
    ).toMatch(/invalid value/)
    expect(
      await db.as(stranger, () => errorOf(db.query(`select public.portal_update_service($1, $2, true, 1, 1, 'x', 'x')`, [clinic, clinicService]))),
    ).toMatch(/not allowed/)
  })

  it('members create slots in Montréal time, without overlaps', async () => {
    const created = await one<{ n: number }>(owner, `select public.portal_create_slots($1, $2, current_date + 3, '09:00', '10:00', 30) as n`, [clinic, clinicService])
    expect(created.n).toBe(2)
    expect((await one<{ n: number }>(owner, `select public.portal_create_slots($1, $2, current_date + 3, '09:00', '10:00', 30) as n`, [clinic, clinicService])).n).toBe(0)

    const slots = await db.query<{ id: string; local: string }>(
      `select id, to_char(starts_at at time zone 'America/Montreal', 'HH24:MI') as local from public.appointment_slots where provider_id = $1 order by starts_at`,
      [clinic],
    )
    expect(slots.map((s) => s.local)).toEqual(['09:00', '09:30'])
    ;[slotA, slotB] = slots.map((s) => s.id) as [string, string]

    expect(await db.as(owner, () => errorOf(db.query(`select public.portal_create_slots($1, $2, current_date + 3, '10:00', '09:00', 30)`, [clinic, clinicService])))).toMatch(
      /invalid time range/,
    )
    expect(await db.as(owner, () => errorOf(db.query(`select public.portal_create_slots($1, 'mri', current_date + 3, '09:00', '10:00', 30)`, [clinic])))).toMatch(
      /not offered/,
    )
    expect(
      await db.as(stranger, () => errorOf(db.query(`select public.portal_create_slots($1, $2, current_date + 3, '13:00', '14:00', 30)`, [clinic, clinicService]))),
    ).toMatch(/not allowed/)
  })

  it('open slots of partners taking online bookings are public', async () => {
    expect(await db.as(null, () => db.query(`select id from public.appointment_slots where provider_id = $1 order by starts_at`, [clinic]))).toEqual([
      { id: slotA },
      { id: slotB },
    ])
    const synthetic = await one<{ n: number }>(null, `select count(*)::int as n from public.appointment_slots`)
    expect(synthetic.n).toBeGreaterThan(2)
  })
})

describe('booking', () => {
  it('a patient books an open slot; nobody else can book it', async () => {
    appointment = (await one<{ id: string }>(patient, `select public.book_slot($1, 'Douleur au genou') as id`, [slotA])).id
    expect(await db.query(`select status from public.appointment_slots where id = $1`, [slotA])).toEqual([{ status: 'booked' }])
    expect(await db.as(otherPatient, () => errorOf(db.query(`select public.book_slot($1)`, [slotA])))).toMatch(/no longer available/)
    expect(await db.as(null, () => errorOf(db.query(`select public.book_slot($1)`, [slotB])))).toMatch(/permission denied/)
  })

  it('notifies the patient and the clinic team', async () => {
    expect(await db.query(`select kind from public.notifications where user_id = $1`, [patient])).toEqual([{ kind: 'appointment_requested' }])
    expect(await db.query(`select kind from public.notifications where user_id = $1 order by created_at`, [owner])).toEqual([
      { kind: 'claim_approved' },
      { kind: 'portal_booking_requested' },
    ])
  })

  it('only the patient and the clinic see the appointment', async () => {
    expect(await db.as(patient, () => db.query(`select id from public.appointments`))).toEqual([{ id: appointment }])
    expect(await db.as(otherPatient, () => db.query(`select id from public.appointments`))).toEqual([])
    expect(await db.as(owner, () => db.query(`select id from public.appointments`))).toEqual([{ id: appointment }])
    expect(await db.as(stranger, () => db.query(`select id from public.appointments`))).toEqual([])
  })

  it('the patient still sees the time of the slot they booked, and nobody else does', async () => {
    const mine = await db.as(patient, () =>
      db.query(`select a.id, s.id as slot_id, s.status from public.appointments a join public.appointment_slots s on s.id = a.slot_id`),
    )
    expect(mine).toEqual([{ id: appointment, slot_id: slotA, status: 'booked' }])
    // Embedded the way the app reads it.
    expect(await db.as(patient, () => db.query(`select starts_at from public.appointment_slots where id = $1`, [slotA]))).toHaveLength(1)
    expect(await db.as(otherPatient, () => db.query(`select id from public.appointment_slots where id = $1`, [slotA]))).toEqual([])
    expect(await db.as(null, () => db.query(`select id from public.appointment_slots where id = $1`, [slotA]))).toEqual([])
    expect(await db.as(owner, () => db.query(`select id from public.appointment_slots where id = $1`, [slotA]))).toEqual([{ id: slotA }])
  })

  it('the API never shows which staff member created a slot', async () => {
    for (const user of [null, patient, owner]) {
      expect(await db.as(user, () => errorOf(db.query(`select created_by from public.appointment_slots limit 1`)))).toMatch(/permission denied/)
    }
  })

  it("the clinic sees the patient's contact details for its appointments only", async () => {
    const rows = await db.as(owner, () => db.query(`select patient_email, reason, status from public.portal_list_appointments($1)`, [clinic]))
    expect(rows).toEqual([{ patient_email: 'patient@example.com', reason: 'Douleur au genou', status: 'requested' }])
    expect(await db.as(stranger, () => errorOf(db.query(`select * from public.portal_list_appointments($1)`, [clinic])))).toMatch(/not allowed/)
  })

  it('the clinic confirms; impossible steps are refused', async () => {
    await db.as(owner, () => db.query(`select public.portal_respond_appointment($1, 'confirm')`, [appointment]))
    expect(await db.query(`select status from public.appointments where id = $1`, [appointment])).toEqual([{ status: 'confirmed' }])
    expect(await db.query(`select kind from public.notifications where user_id = $1 order by created_at desc limit 1`, [patient])).toEqual([
      { kind: 'appointment_confirmed' },
    ])
    expect(await db.as(owner, () => errorOf(db.query(`select public.portal_respond_appointment($1, 'decline')`, [appointment])))).toMatch(
      /cannot decline an appointment that is confirmed/,
    )
    expect(await db.as(stranger, () => errorOf(db.query(`select public.portal_respond_appointment($1, 'complete')`, [appointment])))).toMatch(/not allowed/)
  })

  it('the patient cancels; the slot opens again', async () => {
    expect(await db.as(otherPatient, () => errorOf(db.query(`select public.cancel_appointment($1)`, [appointment])))).toMatch(/not found/)
    await db.as(patient, () => db.query(`select public.cancel_appointment($1)`, [appointment]))
    expect(await db.query(`select a.status, s.status as slot from public.appointments a join public.appointment_slots s on s.id = a.slot_id where a.id = $1`, [appointment])).toEqual([
      { status: 'cancelled_by_patient', slot: 'open' },
    ])
    expect(await db.as(patient, () => errorOf(db.query(`select public.cancel_appointment($1)`, [appointment])))).toMatch(/already cancelled_by_patient/)
  })

  it("can't book a slot starting within the hour", async () => {
    const [soon] = await db.query<{ id: string }>(
      `insert into public.appointment_slots (provider_id, specialty_code, starts_at, ends_at) values ($1, $2, now() + interval '30 minutes', now() + interval '60 minutes') returning id`,
      [clinic, clinicService],
    )
    expect(await db.as(patient, () => errorOf(db.query(`select public.book_slot($1)`, [soon!.id])))).toMatch(/too soon/)
  })

  it('members remove open slots, not booked ones', async () => {
    await db.as(patient, () => db.query(`select public.book_slot($1)`, [slotB]))
    expect(await db.as(owner, () => errorOf(db.query(`select public.portal_cancel_slot($1)`, [slotB])))).toMatch(/only open slots/)
    await db.as(owner, () => db.query(`select public.portal_cancel_slot($1)`, [slotA]))
    expect(await db.query(`select status from public.appointment_slots where id = $1`, [slotA])).toEqual([{ status: 'cancelled' }])
  })
})
