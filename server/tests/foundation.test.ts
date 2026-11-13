import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, errorOf, type TestDb } from './support/db'

let db: TestDb
let alice: string
let bob: string
let medicationId: string
let alicePrescription: string
let bobPrescription: string

async function addPrescription(userId: string) {
  const [row] = await db.query<{ id: string }>(
    `insert into public.prescriptions (user_id, medication_id, medication_name, dosage, frequency, start_date)
     values ($1, $2, 'Amlodipine', '5', 'daily', current_date) returning id`,
    [userId, medicationId],
  )
  return row!.id
}

beforeAll(async () => {
  db = await createTestDb({ seeds: ['seed.sql'] })
  alice = await db.createUser('alice@example.com')
  bob = await db.createUser('bob@example.com')
  medicationId = (await db.query<{ id: string }>(`select id from public.medications order by name limit 1`))[0]!.id
  alicePrescription = await addPrescription(alice)
  bobPrescription = await addPrescription(bob)
})

afterAll(() => db.close())

describe('profiles', () => {
  it('are created by the sign-up trigger', async () => {
    const rows = await db.query(`select email from public.profiles where id = $1`, [alice])
    expect(rows).toEqual([{ email: 'alice@example.com' }])
  })

  it("can't have their email changed from the API (it used to block other people's sign-up)", async () => {
    const message = await db.as(alice, () =>
      errorOf(db.query(`update public.profiles set email = 'victim@example.com' where id = $1`, [alice])),
    )
    expect(message).toMatch(/permission denied/)
    await db.createUser('victim@example.com')
  })

  it('keep the display name editable by their owner only', async () => {
    await db.as(alice, () => db.query(`update public.profiles set full_name = 'Alice' where id = $1`, [alice]))
    await db.as(alice, () => db.query(`update public.profiles set full_name = 'hacked' where id = $1`, [bob]))
    const rows = await db.query(`select id, full_name from public.profiles where id in ($1, $2) order by email`, [alice, bob])
    expect(rows).toEqual([
      { id: alice, full_name: 'Alice' },
      { id: bob, full_name: null },
    ])
  })
})

describe('dose logs', () => {
  const insertLog = (userId: string, prescriptionId: string) =>
    db.query(
      `insert into public.dose_logs (user_id, prescription_id, logged_at, status) values ($1, $2, now(), 'taken') returning id`,
      [userId, prescriptionId],
    )

  it("can't point at someone else's prescription", async () => {
    const message = await db.as(alice, () => errorOf(insertLog(alice, bobPrescription)))
    expect(message).toMatch(/row-level security/)
  })

  it('work for your own prescriptions', async () => {
    const rows = await db.as(alice, () => insertLog(alice, alicePrescription))
    expect(rows).toHaveLength(1)
  })
})

describe('prescriptions', () => {
  it('are private to their owner', async () => {
    const seenByAlice = await db.as(alice, () => db.query(`select user_id from public.prescriptions`))
    expect(seenByAlice.every((row) => row.user_id === alice)).toBe(true)
  })

  it('medications stay readable by visitors', async () => {
    const rows = await db.as(null, () => db.query(`select count(*)::int as n from public.medications`))
    expect(rows[0]!.n).toBeGreaterThan(0)
  })
})

describe('private schema', () => {
  // Helpers that RLS policies and invoker functions need. Everything else must stay closed.
  const CALLABLE_BY_API_ROLES = ['distance_km', 'fold', 'has_role', 'is_member', 'is_open']

  it('no private function is callable by the API roles unless allowed', async () => {
    const open = await db.query<{ name: string; role: string }>(`
      select p.proname as name, r.rolname as role
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      cross join (values ('anon'), ('authenticated')) as r(rolname)
      where n.nspname = 'private' and has_function_privilege(r.rolname, p.oid, 'execute')
      order by 1, 2`)
    expect(open.filter((row) => !CALLABLE_BY_API_ROLES.includes(row.name))).toEqual([])
  })
})

describe('audit log', () => {
  it('rejects direct writes from the API', async () => {
    const insert = await db.as(alice, () => errorOf(db.query(`insert into public.audit_log (action, entity_table) values ('x', 'y')`)))
    expect(insert).toMatch(/permission denied/)
    const helper = await db.as(alice, () => errorOf(db.query(`select private.log_audit('x', 'y')`)))
    expect(helper).toMatch(/permission denied/)
  })

  it('is written by server functions, readable by the patient it concerns, and append-only', async () => {
    await db.exec(`
      create function public.test_touch_prescription(p_id uuid) returns void
      language plpgsql security definer set search_path = '' as $$
      declare v_owner uuid;
      begin
        select user_id into v_owner from public.prescriptions where id = p_id;
        if v_owner is distinct from auth.uid() then raise exception 'not allowed' using errcode = '42501'; end if;
        perform private.log_audit('prescription.touched', 'prescriptions', p_id, v_owner);
      end; $$;
    `)
    await db.as(alice, () => db.query(`select public.test_touch_prescription($1)`, [alicePrescription]))
    expect(await db.as(alice, () => errorOf(db.query(`select public.test_touch_prescription($1)`, [bobPrescription])))).toMatch(
      /not allowed/,
    )

    expect(await db.as(alice, () => db.query(`select actor_id, subject_user_id, action from public.audit_log`))).toEqual([
      { actor_id: alice, subject_user_id: alice, action: 'prescription.touched' },
    ])
    expect(await db.as(bob, () => db.query(`select id from public.audit_log`))).toEqual([])
    expect(await errorOf(db.exec(`update public.audit_log set action = 'edited'`))).toMatch(/append-only/)
    expect(await errorOf(db.exec(`delete from public.audit_log`))).toMatch(/append-only/)
  })
})
