import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp'

const SUPABASE_DIR = join(import.meta.dirname, '..', '..', 'supabase')
const BOOTSTRAP = readFileSync(join(import.meta.dirname, 'supabase-bootstrap.sql'), 'utf8')

function readSql(...parts: string[]) {
  return readFileSync(join(SUPABASE_DIR, ...parts), 'utf8')
}

/** Every migration, in file-name order (001_…, 002_…). */
export function migrations(): { name: string; sql: string }[] {
  return readdirSync(join(SUPABASE_DIR, 'migrations'))
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: readSql('migrations', name) }))
}

export type Row = Record<string, unknown>

export type TestDb = {
  pg: PGlite
  /** Runs SQL as the database owner (like the Supabase SQL editor). */
  exec: (sql: string) => Promise<void>
  query: <T extends Row = Row>(sql: string, params?: unknown[]) => Promise<T[]>
  /** Creates a user in auth.users (the sign-up trigger creates the profile). */
  createUser: (email?: string) => Promise<string>
  /** Runs `fn` as the API role `authenticated`, signed in as `userId` (or as `anon` when null). */
  as: <T>(userId: string | null, fn: () => Promise<T>) => Promise<T>
  close: () => Promise<void>
}

export async function createTestDb(options: { upTo?: string; seeds?: string[] } = {}): Promise<TestDb> {
  const pg = new PGlite({ extensions: { uuid_ossp } })
  await pg.exec(BOOTSTRAP)

  for (const migration of migrations()) {
    if (options.upTo && migration.name > options.upTo) break
    try {
      await pg.exec(migration.sql)
    } catch (error) {
      throw new Error(`Migration ${migration.name} failed: ${(error as Error).message}`)
    }
  }
  for (const seed of options.seeds ?? []) {
    await pg.exec(readSql('seeds', seed))
  }

  const query = async <T extends Row = Row>(sql: string, params?: unknown[]) =>
    (await pg.query<T>(sql, params)).rows

  return {
    pg,
    exec: async (sql) => {
      await pg.exec(sql)
    },
    query,
    createUser: async (email) => {
      const id = randomUUID()
      await pg.query('insert into auth.users (id, email) values ($1, $2)', [id, email ?? `${id}@example.com`])
      return id
    },
    as: async (userId, fn) => {
      const claims = userId ? { sub: userId, role: 'authenticated' } : { role: 'anon' }
      await pg.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)])
      await pg.exec(userId ? 'set role authenticated' : 'set role anon')
      try {
        return await fn()
      } finally {
        await pg.exec('reset role')
        await pg.query(`select set_config('request.jwt.claims', '', false)`)
      }
    },
    close: () => pg.close(),
  }
}

/** Resolves to the error message, or throws if the statement unexpectedly succeeded. */
export async function errorOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    return (error as Error).message
  }
  throw new Error('Expected the statement to fail, but it succeeded')
}
