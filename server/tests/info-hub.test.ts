import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, errorOf, type TestDb } from './support/db'

let db: TestDb

beforeAll(async () => {
  db = await createTestDb({ seeds: ['seed.sql', 'info_hub.sql'] })
})

afterAll(() => db.close())

describe('health information hub', () => {
  it('gives every medication a URL slug, including new ones', async () => {
    const slugs = await db.query<{ slug: string }>(`select slug from public.medications order by slug`)
    expect(slugs.map((r) => r.slug)).toContain('metformin')
    await db.exec(`insert into public.medications (name) values ('Acide acétylsalicylique 81 mg')`)
    const [row] = await db.query(`select slug from public.medications where name like 'Acide%'`)
    expect(row!.slug).toBe('acide-acetylsalicylique-81-mg')
  })

  it('has French content for the seeded medications', async () => {
    const [row] = await db.as(null, () =>
      db.query(`select name_fr, side_effects_fr from public.medications where slug = 'atorvastatin'`),
    )
    expect(row).toMatchObject({ name_fr: 'Atorvastatine' })
  })

  it('has every topic in both languages, linked to known kinds of care', async () => {
    const counts = await db.query<{ locale: string; n: number }>(
      `select locale, count(*)::int as n from public.health_topics group by locale order by locale`,
    )
    expect(counts[0]!.n).toBe(counts[1]!.n)
    expect(counts[0]!.n).toBeGreaterThanOrEqual(10)

    const unknown = await db.query(`
      select t.slug, code from public.health_topics t, unnest(t.specialty_codes) code
      where code not in (select code from public.specialties)`)
    expect(unknown).toEqual([])

    // Phase 2's goal: every topic leads to a matching search.
    const unlinked = await db.query(`select slug, locale from public.health_topics where coalesce(cardinality(specialty_codes), 0) = 0`)
    expect(unlinked).toEqual([])
  })

  it('is readable by visitors and not editable through the API', async () => {
    const topics = await db.as(null, () => db.query(`select slug from public.health_topics where locale = 'fr'`))
    expect(topics.length).toBeGreaterThan(0)
    expect(await db.as(null, () => errorOf(db.query(`update public.health_topics set title = 'x'`)))).toMatch(/permission denied/)
    expect(await db.as(null, () => errorOf(db.query(`update public.medications set name = 'x'`)))).toMatch(/permission denied/)
  })
})
