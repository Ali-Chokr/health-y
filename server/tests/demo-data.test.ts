import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, type TestDb } from './support/db'

// The README tells people to remove the demo directory with one statement. It must keep
// working after the demo listings have been used, and leave nothing that still looks real.

let db: TestDb
let patient: string
let clinic: string

beforeAll(async () => {
  db = await createTestDb({ seeds: ['seed.sql', 'synthetic_directory.sql', 'info_hub.sql', 'synthetic_slots.sql'] })
  patient = await db.createUser('patient@example.com')
  const [row] = await db.query<{ id: string }>(`
    select p.id from public.providers p
    where p.source = 'synthetic' and p.is_partner and exists (select 1 from public.appointment_slots s where s.provider_id = p.id)
    order by p.name limit 1`)
  clinic = row!.id
})

afterAll(() => db.close())

describe('removing the demo data', () => {
  it('works after demo listings were booked, saved and used to confirm prescriptions', async () => {
    const [slot] = await db.query<{ id: string }>(
      `select id from public.appointment_slots where provider_id = $1 and status = 'open' and starts_at > now() + interval '2 hours' order by starts_at limit 1`,
      [clinic],
    )
    await db.as(patient, () => db.query(`select public.book_slot($1, 'Contrôle')`, [slot!.id]))
    await db.as(patient, () => db.query(`insert into public.saved_providers (user_id, provider_id) values ($1, $2)`, [patient, clinic]))
    const [rx] = await db.query<{ id: string }>(
      `insert into public.prescriptions (user_id, medication_name, dosage, unit, frequency, frequency_per_day, start_date,
                                         source, prescriber_provider_id, confirmed_at)
       values ($1, 'Metformin', '500', 'mg', 'daily', 1, current_date, 'partner_confirmed', $2, now()) returning id`,
      [patient, clinic],
    )

    await db.query(`delete from public.providers where source = 'synthetic'`)

    expect(await db.query(`select count(*)::int as n from public.providers where source = 'synthetic'`)).toEqual([{ n: 0 }])
    expect(await db.query(`select count(*)::int as n from public.appointments where patient_id = $1`, [patient])).toEqual([{ n: 0 }])
    expect(await db.query(`select count(*)::int as n from public.saved_providers where user_id = $1`, [patient])).toEqual([{ n: 0 }])
    // A confirmation from a clinic that no longer exists isn't a confirmation: it can't be ordered with.
    expect(await db.query(`select source, prescriber_provider_id, confirmed_at from public.prescriptions where id = $1`, [rx!.id])).toEqual([
      { source: 'self_entered', prescriber_provider_id: null, confirmed_at: null },
    ])
  })

  it('still refuses to delete a booked slot on its own', async () => {
    const patient2 = await db.createUser('patient2@example.com')
    const [provider] = await db.query<{ id: string }>(
      `insert into public.providers (type, name, network, address, postal_code, latitude, longitude, is_partner, booking_enabled, source)
       values ('clinic', 'Clinique réelle', 'private', '1 rue Test', 'H2T 1S6', 45.52, -73.59, true, true, 'manual') returning id`,
    )
    const [slot] = await db.query<{ id: string }>(
      `insert into public.appointment_slots (provider_id, specialty_code, starts_at, ends_at)
       values ($1, 'physiotherapy', now() + interval '2 days', now() + interval '2 days 30 minutes') returning id`,
      [provider!.id],
    )
    await db.as(patient2, () => db.query(`select public.book_slot($1)`, [slot!.id]))
    await expect(db.query(`delete from public.appointment_slots where id = $1`, [slot!.id])).rejects.toThrow(/foreign key/)
  })
})
