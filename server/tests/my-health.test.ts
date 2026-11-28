import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, errorOf, type TestDb } from './support/db'

// Montréal is UTC-5 in November.
const AT_0830 = '2026-11-11T13:30:00Z' // 08:30 in Montréal
const AT_1030 = '2026-11-11T15:30:00Z' // 10:30 in Montréal
const DOSE_0800 = '2026-11-11T13:00:00Z'
const DOSE_2000 = '2026-11-12T01:00:00Z'

let db: TestDb
let alice: string
let bob: string
let alicePrescription: string
let providerId: string

type Slot = { prescription_id: string; scheduled_for: string; status: string }

const schedule = (userId: string, now: string) =>
  db.as(userId, () => db.query<Slot>(`select prescription_id, scheduled_for::text, status from public.get_dose_schedule('2026-11-11', $1)`, [now]))

beforeAll(async () => {
  db = await createTestDb({ seeds: ['seed.sql'] })
  alice = await db.createUser('alice@example.com')
  bob = await db.createUser('bob@example.com')

  const [rx] = await db.query<{ id: string }>(
    `insert into public.prescriptions (user_id, medication_name, dosage, frequency, frequency_per_day, start_date, dose_times, supply_end_date)
     values ($1, 'Metformin', '500', 'twice a day', 2, '2026-11-01', '{08:00,20:00}', '2026-11-15') returning id`,
    [alice],
  )
  alicePrescription = rx!.id
  await db.query(
    `insert into public.prescriptions (user_id, medication_name, dosage, frequency, start_date, dose_times)
     values ($1, 'Lisinopril', '10', 'daily', '2026-11-01', '{08:00}')`,
    [bob],
  )
  const [provider] = await db.query<{ id: string }>(
    `insert into public.providers (type, name, network, address, latitude, longitude) values ('clinic', 'Test clinic', 'private', '1 rue Test', 45.5, -73.6) returning id`,
  )
  providerId = provider!.id
})

afterAll(() => db.close())

describe('dose schedule', () => {
  it("lists today's doses in Montréal time with their status", async () => {
    const slots = await schedule(alice, AT_0830)
    expect(slots.map((s) => s.status)).toEqual(['due', 'pending'])
    expect(slots.every((s) => s.prescription_id === alicePrescription)).toBe(true)
  })

  it('marks a dose missed an hour after it was due', async () => {
    expect((await schedule(alice, AT_1030)).map((s) => s.status)).toEqual(['missed', 'pending'])
  })

  it('logs a dose, and logging again changes it instead of duplicating it', async () => {
    await db.as(alice, () => db.query(`select public.log_dose($1, $2, 'taken')`, [alicePrescription, DOSE_0800]))
    expect((await schedule(alice, AT_1030))[0]!.status).toBe('taken')

    await db.as(alice, () => db.query(`select public.log_dose($1, $2, 'skipped')`, [alicePrescription, DOSE_0800]))
    expect((await schedule(alice, AT_1030))[0]!.status).toBe('skipped')
    const logs = await db.query(`select count(*)::int as n from public.dose_logs where prescription_id = $1`, [alicePrescription])
    expect(logs[0]!.n).toBe(1)
    await db.as(alice, () => db.query(`select public.log_dose($1, $2, 'taken')`, [alicePrescription, DOSE_0800]))
  })

  it("logs any of today's doses ahead of time, but not tomorrow's", async () => {
    // Relative to the real clock: log_dose doesn't take the time as a parameter, so it can't be bypassed.
    const [{ id }] = await db.query<{ id: string }>(
      `insert into public.prescriptions (user_id, medication_name, dosage, frequency, start_date, dose_times)
       values ($1, 'Soir', '1', 'daily', (now() at time zone 'America/Montreal')::date - 1, '{23:59}') returning id`,
      [alice],
    )
    const today = `(((now() at time zone 'America/Montreal')::date + time '23:59') at time zone 'America/Montreal')`
    const tomorrow = `((((now() at time zone 'America/Montreal')::date + 1) + time '23:59') at time zone 'America/Montreal')`

    await db.as(alice, () => db.query(`select public.log_dose($1, ${today}, 'taken')`, [id]))
    expect(await db.query(`select status from public.dose_logs where prescription_id = $1`, [id])).toEqual([{ status: 'taken' }])
    await db.as(alice, () => db.query(`select public.log_dose($1, ${today}, 'skipped')`, [id]))

    expect(await db.as(alice, () => errorOf(db.query(`select public.log_dose($1, ${tomorrow}, 'taken')`, [id])))).toMatch(/too early/)
    await db.query(`delete from public.prescriptions where id = $1`, [id])
  })

  it("refuses doses that aren't on the schedule, or belong to someone else", async () => {
    const offSchedule = await db.as(alice, () =>
      errorOf(db.query(`select public.log_dose($1, '2026-11-11T14:00:00Z', 'taken')`, [alicePrescription])),
    )
    expect(offSchedule).toMatch(/not a scheduled dose/)
    expect(await db.as(bob, () => errorOf(db.query(`select public.log_dose($1, $2, 'taken')`, [alicePrescription, DOSE_0800])))).toMatch(
      /not a scheduled dose/,
    )
    expect(await db.as(alice, () => errorOf(db.query(`select public.log_dose($1, $2, 'lost')`, [alicePrescription, DOSE_2000])))).toMatch(
      /invalid status/,
    )
  })
})

describe('adherence', () => {
  it('counts the doses due over the last days, per prescription', async () => {
    const [row] = await db.as(alice, () =>
      db.query<{ scheduled: number; taken: number; skipped: number; missed: number }>(
        `select scheduled, taken, skipped, missed from public.get_adherence(7, $1)`,
        [AT_1030],
      ),
    )
    // Nov 5–10: 2 doses a day, plus 08:00 on Nov 11 (taken).
    expect(row).toEqual({ scheduled: 13, taken: 1, skipped: 0, missed: 12 })
  })

  it('counts a dose logged before its time right away', async () => {
    const adherence = () =>
      db.as(alice, () =>
        db.query<{ scheduled: number; taken: number; skipped: number; missed: number }>(
          `select scheduled, taken, skipped, missed from public.get_adherence(7, $1)`,
          [AT_1030],
        ),
      )
    // At 10:30, the 20:00 dose isn't due yet: taken early, it counts now.
    await db.as(alice, () => db.query(`select public.log_dose($1, $2, 'taken')`, [alicePrescription, DOSE_2000]))
    expect((await adherence())[0]).toEqual({ scheduled: 14, taken: 2, skipped: 0, missed: 12 })

    // Skipped early counts too, as skipped. Never as missed.
    await db.as(alice, () => db.query(`select public.log_dose($1, $2, 'skipped')`, [alicePrescription, DOSE_2000]))
    expect((await adherence())[0]).toEqual({ scheduled: 14, taken: 1, skipped: 1, missed: 12 })

    await db.query(`delete from public.dose_logs where prescription_id = $1 and scheduled_for = $2`, [alicePrescription, DOSE_2000])
    expect((await adherence())[0]).toEqual({ scheduled: 13, taken: 1, skipped: 0, missed: 12 })
  })
})

describe('scheduled jobs', () => {
  it('reminds people of missed doses, once', async () => {
    expect((await db.query(`select private.run_dose_reminders($1) as n`, [AT_1030]))[0]!.n).toBe(1)
    expect((await db.query(`select private.run_dose_reminders($1) as n`, [AT_1030]))[0]!.n).toBe(0)
    const reminders = await db.query(`select user_id, data->>'medication_name' as med from public.notifications where kind = 'dose_missed'`)
    expect(reminders).toEqual([{ user_id: bob, med: 'Lisinopril' }])
  })

  it('warns when a supply is about to run out, once', async () => {
    expect((await db.query(`select private.run_supply_alerts('2026-11-11T15:00:00Z') as n`))[0]!.n).toBe(1)
    expect((await db.query(`select private.run_supply_alerts('2026-11-11T15:00:00Z') as n`))[0]!.n).toBe(0)
  })

  it("can't be run from the API", async () => {
    expect(await db.as(alice, () => errorOf(db.query(`select private.run_dose_reminders()`)))).toMatch(/permission denied/)
  })
})

describe('notifications', () => {
  it('are private, read-only except for marking them read', async () => {
    expect(await db.as(alice, () => db.query(`select kind from public.notifications`))).toEqual([{ kind: 'supply_low' }])
    expect(await db.as(null, () => errorOf(db.query(`select * from public.notifications`)))).toMatch(/permission denied/)
    expect(
      await db.as(alice, () => errorOf(db.query(`insert into public.notifications (user_id, kind) values ($1, 'fake')`, [alice]))),
    ).toMatch(/permission denied/)
    expect(await db.as(alice, () => errorOf(db.query(`update public.notifications set kind = 'x'`)))).toMatch(/permission denied/)
  })

  it('count as unread in the header until marked read', async () => {
    const summary = () => db.as(alice, () => db.query<{ s: { unread_notifications: number } }>(`select public.get_my_account_summary() as s`))
    expect((await summary())[0]!.s.unread_notifications).toBe(1)
    expect((await db.as(alice, () => db.query(`select public.mark_notifications_read() as n`)))[0]!.n).toBe(1)
    expect((await summary())[0]!.s.unread_notifications).toBe(0)
  })
})

describe('saved providers', () => {
  it('are private to each user', async () => {
    await db.as(alice, () => db.query(`insert into public.saved_providers (user_id, provider_id) values ($1, $2)`, [alice, providerId]))
    expect(await db.as(bob, () => db.query(`select * from public.saved_providers`))).toEqual([])
    expect(
      await db.as(bob, () => errorOf(db.query(`insert into public.saved_providers (user_id, provider_id) values ($1, $2)`, [alice, providerId]))),
    ).toMatch(/row-level security/)
  })
})

describe('prescriptions', () => {
  it('can be for a medication that is not in the list', async () => {
    const rows = await db.as(alice, () =>
      db.query(
        `insert into public.prescriptions (user_id, medication_name, dosage, frequency, start_date) values ($1, 'Vitamine D', '1000', 'daily', '2026-11-01') returning medication_id`,
        [alice],
      ),
    )
    expect(rows).toEqual([{ medication_id: null }])
  })
})

describe('export_my_data', () => {
  it("includes the caller's own data only", async () => {
    const [{ data }] = (await db.as(alice, () => db.query(`select public.export_my_data() as data`))) as [
      { data: { profile: { email: string }; prescriptions: unknown[]; dose_logs: unknown[]; notifications: unknown[]; saved_providers: unknown[] } },
    ]
    expect(data.profile.email).toBe('alice@example.com')
    expect(data.prescriptions).toHaveLength(2)
    expect(data.dose_logs).toHaveLength(1)
    expect(data.notifications).toHaveLength(1)
    expect(data.saved_providers).toHaveLength(1)
  })
})
