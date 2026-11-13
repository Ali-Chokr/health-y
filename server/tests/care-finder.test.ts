import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, errorOf, type TestDb } from './support/db'

type Result = {
  id: string
  name: string
  type: string
  network: string
  distance_km: number | null
  open_now: boolean
  coverage: string | null
  specialty_codes: string[]
  languages: string[]
  wheelchair_accessible: boolean | null
  is_partner: boolean
  booking_enabled: boolean
  total_count: string | number
}

const PLATEAU = { lat: 45.525, lng: -73.581 }
// A Wednesday at 10:00 and a Sunday at 03:00, Montréal time (UTC-5 in November).
const WEDNESDAY_10AM = '2026-11-11T15:00:00Z'
const SUNDAY_3AM = '2026-11-15T08:00:00Z'

let db: TestDb
let admin: string
let user: string

async function search(args: Record<string, unknown> = {}, as: string | null = null) {
  const names = Object.keys(args)
  const sql = `select * from public.search_providers(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')})`
  return db.as(as, () => db.query<Result>(sql, Object.values(args)))
}

beforeAll(async () => {
  db = await createTestDb({ seeds: ['seed.sql', 'synthetic_directory.sql'] })
  admin = await db.createUser('admin@example.com')
  user = await db.createUser('user@example.com')
  await db.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [admin])
})

afterAll(() => db.close())

describe('reference data and synthetic directory', () => {
  it('is loaded', async () => {
    const [counts] = await db.query<{ specialties: number; boroughs: number; providers: number }>(`
      select (select count(*)::int from public.specialties) as specialties,
             (select count(*)::int from public.boroughs) as boroughs,
             (select count(*)::int from public.providers where source = 'synthetic') as providers`)
    expect(counts).toEqual({ specialties: 24, boroughs: 20, providers: expect.any(Number) })
    expect(counts!.providers).toBeGreaterThan(250)
  })
})

describe('search_providers', () => {
  it('finds the nearest physiotherapists first, all within the radius', async () => {
    const rows = await search({ p_lat: PLATEAU.lat, p_lng: PLATEAU.lng, p_radius_km: 3, p_specialty: 'physiotherapy' })
    expect(rows.length).toBeGreaterThan(0)
    const distances = rows.map((r) => r.distance_km!)
    expect(distances).toEqual([...distances].sort((a, b) => a - b))
    expect(Math.max(...distances)).toBeLessThanOrEqual(3)
    expect(rows.every((r) => r.specialty_codes.includes('physiotherapy') && r.coverage !== null)).toBe(true)
  })

  it('works for visitors (anon) and without a location', async () => {
    const rows = await search({ p_specialty: 'pharmacy', p_limit: 5 })
    expect(rows).toHaveLength(5)
    expect(rows.every((r) => r.distance_km === null)).toBe(true)
    expect(Number(rows[0]!.total_count)).toBeGreaterThan(5)
  })

  it('filters by public network and coverage (physiotherapy for free = CLSC or hospital)', async () => {
    const rows = await search({ p_specialty: 'physiotherapy', p_coverage: ['public_network'], p_limit: 100 })
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((r) => r.network === 'public' && ['clsc', 'hospital'].includes(r.type))).toBe(true)
  })

  it('filters by language, wheelchair access and online booking', async () => {
    const spanish = await search({ p_language: 'es', p_limit: 100 })
    expect(spanish.every((r) => r.languages.includes('es'))).toBe(true)

    const accessible = await search({ p_wheelchair: true, p_limit: 100 })
    expect(accessible.every((r) => r.wheelchair_accessible === true)).toBe(true)

    const bookable = await search({ p_bookable: true, p_limit: 100 })
    expect(bookable.length).toBeGreaterThan(0)
    expect(bookable.every((r) => r.is_partner && r.booking_enabled)).toBe(true)
  })

  it('knows what is open now, in Montréal time', async () => {
    const night = await search({ p_open_now: true, p_now: SUNDAY_3AM, p_limit: 100 })
    expect(night.length).toBeGreaterThan(0)
    expect(night.every((r) => r.open_now && ['hospital', 'pharmacy'].includes(r.type))).toBe(true)

    const morning = await search({ p_open_now: true, p_now: WEDNESDAY_10AM, p_limit: 100 })
    expect(Number(morning[0]!.total_count)).toBeGreaterThan(Number(night[0]!.total_count))
  })

  it('searches names without caring about accents', async () => {
    const rows = await search({ p_name: 'hopital', p_limit: 100 })
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((r) => r.name.startsWith('Hôpital'))).toBe(true)
  })

  it('pages through results', async () => {
    const first = await search({ p_specialty: 'dentistry', p_limit: 10, p_offset: 0 })
    const second = await search({ p_specialty: 'dentistry', p_limit: 10, p_offset: 10 })
    expect(new Set([...first, ...second].map((r) => r.id)).size).toBe(first.length + second.length)
  })
})

describe('get_provider', () => {
  it('returns the listing with services and opening hours', async () => {
    const [{ id }] = (await search({ p_specialty: 'physiotherapy', p_limit: 1 })) as [Result]
    const [{ get_provider: page }] = await db.as(null, () =>
      db.query<{ get_provider: { provider: { id: string }; services: { code: string }[]; hours: unknown[] } }>(
        `select public.get_provider($1)`,
        [id],
      ),
    )
    expect(page.provider.id).toBe(id)
    expect(page.services.map((s) => s.code)).toContain('physiotherapy')
    expect(page.hours.length).toBeGreaterThan(0)
  })

  it('returns null for an unknown provider', async () => {
    const [row] = await db.as(null, () => db.query(`select public.get_provider(gen_random_uuid()) as page`))
    expect(row!.page).toBeNull()
  })
})

describe('directory access rules', () => {
  it('nobody edits the directory through the API', async () => {
    const message = await db.as(admin, () => errorOf(db.query(`update public.providers set name = 'x'`)))
    expect(message).toMatch(/permission denied/)
  })
})

describe('listing reports', () => {
  let providerId: string
  let reportId: string

  beforeAll(async () => {
    providerId = (await search({ p_limit: 1 }))[0]!.id
  })

  it('visitors can report a mistake', async () => {
    const [row] = await db.as(null, () =>
      db.query<{ id: string }>(`select public.submit_listing_report($1, 'wrong_phone', ' Number disconnected ') as id`, [providerId]),
    )
    reportId = row!.id
    const [report] = await db.query(`select kind, message, status, reporter_id from public.listing_reports where id = $1`, [reportId])
    expect(report).toEqual({ kind: 'wrong_phone', message: 'Number disconnected', status: 'open', reporter_id: null })
  })

  it('rejects bad input', async () => {
    expect(await db.as(null, () => errorOf(db.query(`select public.submit_listing_report($1, 'spam')`, [providerId])))).toMatch(/invalid report kind/)
    expect(await db.as(null, () => errorOf(db.query(`select public.submit_listing_report(gen_random_uuid(), 'other')`)))).toMatch(/provider not found/)
  })

  it('only admins see reports', async () => {
    expect(await db.as(null, () => errorOf(db.query(`select * from public.listing_reports`)))).toMatch(/permission denied/)
    expect(await db.as(user, () => db.query(`select * from public.listing_reports`))).toEqual([])
    expect(await db.as(admin, () => db.query(`select id from public.listing_reports`))).toEqual([{ id: reportId }])
  })

  it('only admins resolve reports, once, with an audit entry', async () => {
    expect(await db.as(user, () => errorOf(db.query(`select public.resolve_listing_report($1, 'resolved')`, [reportId])))).toMatch(/not allowed/)

    await db.as(admin, () => db.query(`select public.resolve_listing_report($1, 'resolved', 'Phone fixed')`, [reportId]))
    const [report] = await db.query(`select status, resolved_by, resolution_note from public.listing_reports where id = $1`, [reportId])
    expect(report).toEqual({ status: 'resolved', resolved_by: admin, resolution_note: 'Phone fixed' })

    const audit = await db.query(`select actor_id, action from public.audit_log where entity_id = $1`, [reportId])
    expect(audit).toEqual([{ actor_id: admin, action: 'listing_report.resolved' }])

    expect(await db.as(admin, () => errorOf(db.query(`select public.resolve_listing_report($1, 'dismissed')`, [reportId])))).toMatch(/already resolved/)
  })
})

describe('get_my_account_summary', () => {
  it('tells the header whether the user is an admin', async () => {
    const [mine] = await db.as(admin, () => db.query<{ s: { is_admin: boolean } }>(`select public.get_my_account_summary() as s`))
    expect(mine!.s.is_admin).toBe(true)
    const [theirs] = await db.as(user, () => db.query<{ s: { is_admin: boolean } }>(`select public.get_my_account_summary() as s`))
    expect(theirs!.s.is_admin).toBe(false)
    expect(await db.as(null, () => errorOf(db.query(`select public.get_my_account_summary()`)))).toMatch(/permission denied/)
  })
})
