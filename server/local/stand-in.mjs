// Local stand-in for a Supabase project, for the demo (`npm run demo` in client/) and the
// end-to-end checks (`npm run test:e2e` in client/). No Docker, no account, nothing leaves the machine.
//
//   - Database: PGlite (real Postgres in WebAssembly) with every migration and the demo seeds.
//     Everything is in memory: stopping the stand-in resets it.
//   - Auth (a GoTrue subset): password sign-in, sign-up with email confirmation (as Supabase does by
//     default), email links (PKCE), session refresh, /user (read, change password), logout
//     (local / others / global), password recovery.
//     No email is sent: each one is printed as a "MAIL to=… link=…" line and kept for the demo's
//     inbox page (GET /demo/mail, newest first).
//   - Data API (a PostgREST subset): RPC, table reads with filters, order, limit and embeds,
//     inserts, updates, deletes, single(). Requests run as anon or authenticated, so RLS applies.
//   - Claude Messages API stand-in at /v1/messages, for the checks (canned answers).
//
// Usage: node local/stand-in.mjs [--port 54399] [--admin email] [--setup file.sql]...
// Accounts: pat@example.com (and the --admin email), password "right-password".
// Passwords never reach the log.
import http from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { randomUUID } from 'node:crypto'
import { PGlite, types } from '@electric-sql/pglite'
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp'

const { values: options } = parseArgs({
  options: {
    port: { type: 'string', default: '54399' },
    admin: { type: 'string' },
    setup: { type: 'string', multiple: true, default: [] },
  },
})
const PORT = Number(options.port)
const PASSWORD = 'right-password'
const PAT_ID = '11111111-1111-4111-8111-111111111111'
const SERVER_DIR = join(import.meta.dirname, '..')
const SUPABASE_DIR = join(SERVER_DIR, 'supabase')
const SEEDS = ['seed.sql', 'synthetic_directory.sql', 'info_hub.sql', 'synthetic_slots.sql']

// ------------------------------------------------------------------ database
const iso = (v) => v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')
const db = new PGlite({
  extensions: { uuid_ossp },
  // Values as PostgREST returns them (ISO timestamps, numbers rather than strings).
  parsers: {
    [types.DATE]: (v) => v,
    [types.TIME]: (v) => v,
    [types.TIMESTAMPTZ]: (v) => iso(v),
    [types.TIMESTAMP]: (v) => v.replace(' ', 'T'),
    [types.INT8]: (v) => Number(v),
    [types.NUMERIC]: (v) => Number(v),
  },
})
await db.exec(readFileSync(join(SERVER_DIR, 'tests', 'support', 'supabase-bootstrap.sql'), 'utf8'))
for (const file of readdirSync(join(SUPABASE_DIR, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()) {
  await db.exec(readFileSync(join(SUPABASE_DIR, 'migrations', file), 'utf8'))
}
for (const seed of SEEDS) await db.exec(readFileSync(join(SUPABASE_DIR, 'seeds', seed), 'utf8'))

const USERS = new Map() // email -> { id, email, password, confirmed }
async function addUser(email, password, { id = randomUUID(), confirmed = false } = {}) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email])
  const user = { id, email, password, confirmed }
  USERS.set(email, user)
  return user
}
await addUser('pat@example.com', PASSWORD, { id: PAT_ID, confirmed: true })
if (options.admin) {
  const admin = await addUser(options.admin, PASSWORD, { confirmed: true })
  await db.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [admin.id])
}
for (const file of options.setup) await db.exec(readFileSync(resolve(file), 'utf8'))

// ------------------------------------------------------------------ helpers
// One request at a time: PGlite has a single connection.
let chain = Promise.resolve()
const exclusive = (fn) => {
  const run = chain.then(fn, fn)
  chain = run.catch(() => {})
  return run
}

const json = (value) => JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? Number(v) : v))
function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'X-Supabase-Api-Version': '2024-01-01',
    ...headers,
  })
  res.end(body === undefined ? '' : json(body))
}
const authError = (res, status, errorCode, msg) =>
  send(res, status, { code: status, error_code: errorCode, msg })

// Sessions. The access token is an unsigned JWT: the app checks it by calling /auth/v1/user.
const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
const accessTokens = new Map() // access token -> user id
const refreshTokens = new Map() // refresh token -> user id
const userJson = (user) => ({
  id: user.id,
  aud: 'authenticated',
  role: 'authenticated',
  email: user.email,
  app_metadata: { provider: 'email' },
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
})
function session(user) {
  const now = Math.floor(Date.now() / 1000)
  const claims = {
    sub: user.id,
    email: user.email,
    role: 'authenticated',
    aud: 'authenticated',
    iat: now,
    exp: now + 3600,
    session_id: randomUUID(),
  }
  const access = [b64url({ alg: 'HS256', typ: 'JWT' }), b64url(claims), 'stand-in'].join('.')
  const refresh = randomUUID()
  accessTokens.set(access, user.id)
  refreshTokens.set(refresh, user.id)
  return {
    access_token: access,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: refresh,
    user: userJson(user),
  }
}
const userById = (id) => [...USERS.values()].find((u) => u.id === id)

// Email links: a one-time code, exchanged at /auth/v1/token?grant_type=pkce.
const emailCodes = new Map() // code -> email
const lastEmail = new Map() // `${kind}:${email}` -> time, for Supabase's one-email-a-minute rule
// What the demo's inbox page shows: the emails "sent", and the requests that sent none.
const MAILBOX = [] // newest first: { kind, to, subject, link, sent_at }
const keep = (entry) => {
  MAILBOX.unshift({ ...entry, sent_at: new Date().toISOString() })
  MAILBOX.length = Math.min(MAILBOX.length, 50)
}
function mail(kind, email, redirectTo, subject) {
  const code = randomUUID()
  emailCodes.set(code, email)
  lastEmail.set(`${kind}:${email}`, Date.now())
  const link = new URL(redirectTo || `http://localhost:${PORT}/`)
  link.searchParams.set('code', code)
  console.log(`MAIL to=${email} subject="${subject}" link=${link}`)
  keep({ kind, to: email, subject, link: String(link) })
}
const tooSoon = (kind, email) => Date.now() - (lastEmail.get(`${kind}:${email}`) ?? 0) < 60_000

const ident = (name) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name))
    throw Object.assign(new Error(`bad identifier ${name}`), {
      code: 'PGRST100',
    })
  return `"${name}"`
}
const STATUS = {
  42501: 403,
  23505: 409,
  23503: 409,
  PGRST116: 406,
  PGRST200: 400,
  PGRST202: 404,
}

// "id, name, provider:providers(id, name)" -> parts, respecting parentheses
function splitTop(text) {
  const parts = []
  let depth = 0
  let current = ''
  for (const ch of text) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

async function foreignKey(tx, from, to) {
  const { rows } = await tx.query(
    `select a.attname as col, af.attname as fcol from pg_constraint c
     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     join pg_attribute af on af.attrelid = c.confrelid and af.attnum = c.confkey[1]
     where c.contype = 'f' and c.conrelid = $1::regclass and c.confrelid = $2::regclass limit 1`,
    [`public.${from}`, `public.${to}`],
  )
  return rows[0]
}

// The select list, with embeds as sub-queries (many-to-one as an object, one-to-many as an array).
async function selectList(tx, table, select, alias) {
  const columns = []
  for (const part of splitTop(select || '*')) {
    const embed = /^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/.exec(part)
    if (!embed) {
      columns.push(part === '*' ? `${alias}.*` : `${alias}.${ident(part)}`)
      continue
    }
    const [, name, target, inner] = embed
    const sub = `${alias}_${target}`
    const innerCols = await selectList(tx, target, inner, sub)
    const manyToOne = await foreignKey(tx, table, target)
    if (manyToOne) {
      columns.push(
        `(select to_jsonb(x) from (select ${innerCols} from public.${ident(target)} ${sub} where ${sub}.${ident(manyToOne.fcol)} = ${alias}.${ident(manyToOne.col)}) x) as ${ident(name ?? target)}`,
      )
    } else {
      const oneToMany = await foreignKey(tx, target, table)
      if (!oneToMany)
        throw Object.assign(new Error(`no relationship between ${table} and ${target}`), {
          code: 'PGRST200',
        })
      columns.push(
        `coalesce((select jsonb_agg(to_jsonb(x)) from (select ${innerCols} from public.${ident(target)} ${sub} where ${sub}.${ident(oneToMany.col)} = ${alias}.${ident(oneToMany.fcol)}) x), '[]'::jsonb) as ${ident(name ?? target)}`,
      )
    }
  }
  return columns.join(', ')
}

const columnTypes = new Map()
async function typesOf(tx, table) {
  if (!columnTypes.has(table)) {
    const { rows } = await tx.query(
      `select attname as name, format_type(atttypid, atttypmod) as type from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped`,
      [`public.${table}`],
    )
    columnTypes.set(table, Object.fromEntries(rows.map((r) => [r.name, r.type])))
  }
  return columnTypes.get(table)
}

// Values travel as text and are cast to the column's type, like PostgREST does.
function toParam(value, type = 'text') {
  if (value === null || value === undefined) return null
  if (type.endsWith('[]') && Array.isArray(value)) {
    return `{${value.map((v) => `"${String(v).replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`).join(',')}}`
  }
  if (type.startsWith('json')) return JSON.stringify(value)
  return String(value)
}
const cast = (n, type) => `$${n}::text::${type}`

function where(params, values, alias, types) {
  const clauses = []
  for (const [key, raw] of params) {
    if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(key)) continue
    const m = /^(not\.)?(eq|neq|gt|gte|lt|lte|in|is|like|ilike)\.(.*)$/s.exec(raw)
    if (!m)
      throw Object.assign(new Error(`unsupported filter ${key}=${raw}`), {
        code: 'PGRST100',
      })
    const [, not, op, value] = m
    const col = `${alias}.${ident(key)}`
    let clause
    if (op === 'is')
      clause = `${col} is ${value === 'null' ? 'null' : value === 'true' ? 'true' : 'false'}`
    else if (op === 'in') {
      const items = value
        .replace(/^\(|\)$/g, '')
        .split(',')
        .map((v) => v.replace(/^"|"$/g, ''))
      clause = `${col}::text = any($${values.push(items)}::text[])`
    } else {
      const sqlOp = {
        eq: '=',
        neq: '<>',
        gt: '>',
        gte: '>=',
        lt: '<',
        lte: '<=',
        like: 'like',
        ilike: 'ilike',
      }[op]
      clause = op.endsWith('like')
        ? `${col}::text ${sqlOp} $${values.push(value.replaceAll('*', '%'))}`
        : `${col} ${sqlOp} ${cast(values.push(value), types[key] ?? 'text')}`
    }
    clauses.push(not ? `not (${clause})` : clause)
  }
  return clauses.length ? `where ${clauses.join(' and ')}` : ''
}

function orderBy(params, alias) {
  const order = params.get('order')
  if (!order) return ''
  return (
    'order by ' +
    order
      .split(',')
      .map((part) => {
        const [col, dir, nulls] = part.split('.')
        return `${alias}.${ident(col)} ${dir === 'desc' ? 'desc' : 'asc'}${nulls === 'nullsfirst' ? ' nulls first' : nulls === 'nullslast' ? ' nulls last' : ''}`
      })
      .join(', ')
  )
}

// Runs fn in a transaction as the API role, like PostgREST does for each request.
function asRole(userId, fn) {
  return exclusive(() =>
    db.transaction(async (tx) => {
      const claims = userId ? { sub: userId, role: 'authenticated' } : { role: 'anon' }
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [json(claims)])
      await tx.exec(userId ? 'set local role authenticated' : 'set local role anon')
      return fn(tx)
    }),
  )
}

// ------------------------------------------------------------------ auth
async function auth(req, res, url, body, bearer) {
  const userId = accessTokens.get(bearer) ?? null
  const path = url.pathname

  if (path === '/auth/v1/token') {
    const grant = url.searchParams.get('grant_type')
    if (grant === 'password') {
      const user = USERS.get(body.email)
      if (!user || user.password !== body.password)
        return authError(res, 400, 'invalid_credentials', 'Invalid login credentials')
      if (!user.confirmed) return authError(res, 400, 'email_not_confirmed', 'Email not confirmed')
      return send(res, 200, session(user))
    }
    if (grant === 'pkce') {
      const email = emailCodes.get(body.auth_code)
      if (!email || !body.code_verifier)
        return authError(
          res,
          400,
          'bad_code_verifier',
          'invalid flow state, no valid flow state found',
        )
      emailCodes.delete(body.auth_code) // single use, like Supabase
      const user = USERS.get(email)
      user.confirmed = true // following any emailed link proves the address
      return send(res, 200, session(user))
    }
    if (grant === 'refresh_token') {
      const id = refreshTokens.get(body.refresh_token)
      if (!id)
        return authError(
          res,
          400,
          'refresh_token_not_found',
          'Invalid Refresh Token: Refresh Token Not Found',
        )
      refreshTokens.delete(body.refresh_token)
      return send(res, 200, session(userById(id)))
    }
    return authError(res, 400, 'validation_failed', `unsupported grant_type ${grant}`)
  }

  if (path === '/auth/v1/signup') {
    const existing = USERS.get(body.email)
    // Like Supabase with email confirmation on: the same answer for a taken address, and the
    // existing account (and its password) is left alone. An unconfirmed one gets a new link.
    const user = existing ?? (await exclusive(() => addUser(body.email, body.password)))
    if (!user.confirmed && !tooSoon('signup', user.email))
      mail('signup', user.email, url.searchParams.get('redirect_to'), 'Confirm your signup')
    return send(res, 200, {
      ...userJson(user),
      confirmation_sent_at: new Date().toISOString(),
      identities: existing ? [] : [{}],
    })
  }

  if (path === '/auth/v1/recover' && req.method === 'POST') {
    const user = USERS.get(body.email)
    if (user) {
      if (tooSoon('recovery', user.email)) {
        return authError(
          res,
          429,
          'over_email_send_rate_limit',
          'For security purposes, you can only request this after 60 seconds.',
        )
      }
      mail('recovery', user.email, url.searchParams.get('redirect_to'), 'Reset your password')
    } else {
      // Supabase silently sends nothing. The demo says so, since its accounts aren't real ones.
      console.log(`NO MAIL to=${body.email}: no account uses this address here`)
      keep({ kind: 'no_account', to: body.email, subject: null, link: null })
    }
    return send(res, 200, {}) // the same answer for unknown addresses, like Supabase
  }

  if (path === '/auth/v1/user') {
    const user = userById(userId)
    if (!user)
      return authError(res, 401, 'bad_jwt', 'invalid JWT: unable to parse or verify signature')
    if (req.method === 'PUT' && typeof body?.password === 'string') {
      if (body.password.length < 6)
        return authError(res, 422, 'weak_password', 'Password should be at least 6 characters.')
      if (body.password === user.password)
        return authError(
          res,
          422,
          'same_password',
          'New password should be different from the old password.',
        )
      user.password = body.password
      console.log(`PASSWORD changed for=${user.email}`)
    }
    return send(res, 200, userJson(user))
  }

  if (path === '/auth/v1/logout') {
    const scope = url.searchParams.get('scope') ?? 'global'
    if (scope === 'local') accessTokens.delete(bearer)
    else
      for (const [token, id] of accessTokens)
        if (id === userId && (scope === 'global' || token !== bearer)) accessTokens.delete(token)
    if (scope !== 'others')
      for (const [token, id] of refreshTokens) if (id === userId) refreshTokens.delete(token)
    console.log(`LOGOUT scope=${scope}`)
    return send(res, 204)
  }

  return send(res, 404, {
    msg: `stand-in: no auth handler for ${req.method} ${path}`,
  })
}

// ------------------------------------------------------------------ Claude stand-in
// Canned structured answers for the assistant checks. Logs which beta, key and cache marker it got.
function claude(req, res, body) {
  const key =
    req.headers['x-api-key'] || String(req.headers.authorization ?? '').replace(/^Bearer /, '')
  const cache =
    [
      body.cache_control && 'top',
      Array.isArray(body.system) && body.system.at(-1)?.cache_control && 'system',
    ]
      .filter(Boolean)
      .join('+') || 'none'
  console.log(
    `CLAUDE beta=${req.headers['anthropic-beta'] ?? ''} key=${key === 'fake-anthropic-key' ? 'set' : 'missing'} cache=${cache}`,
  )
  const text = JSON.stringify(body.messages)
  const answer = text.includes('schema-break')
    ? {
        urgency: 'routine',
        specialty_codes: ['not_a_code'],
        explanation: 'x',
        follow_up: null,
      } // invalid: the SDK rejects it
    : text.includes('genou')
      ? {
          urgency: 'routine',
          specialty_codes: ['physiotherapy', 'family_medicine'],
          explanation: 'Un physiothérapeute peut évaluer votre genou sans référence.',
          follow_up: 'Le genou est-il enflé ?',
        }
      : {
          urgency: 'soon',
          specialty_codes: ['walk_in'],
          explanation: 'Une clinique sans rendez-vous peut vous voir rapidement.',
          follow_up: null,
        }
  return send(res, 200, {
    id: 'msg_stand_in',
    type: 'message',
    role: 'assistant',
    model: body.model,
    content: [{ type: 'text', text: JSON.stringify(answer) }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 1200, output_tokens: 60 },
  })
}

// ------------------------------------------------------------------ data API
async function rpc(res, name, body, userId) {
  const result = await asRole(userId, async (tx) => {
    const {
      rows: [fn],
    } = await tx.query(
      `select p.proretset from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`,
      [name],
    )
    if (!fn)
      throw Object.assign(new Error(`Could not find the function public.${name}`), {
        code: 'PGRST202',
      })
    const args = body ?? {}
    const values = Object.values(args).map((v) =>
      v !== null && typeof v === 'object' && !Array.isArray(v) ? json(v) : v,
    )
    const call = `public.${ident(name)}(${Object.keys(args)
      .map((k, i) => `${ident(k)} => $${i + 1}`)
      .join(', ')})`
    if (fn.proretset) return (await tx.query(`select * from ${call}`, values)).rows
    return (await tx.query(`select ${call} as result`, values)).rows[0].result ?? null
  })
  return send(res, 200, result)
}

async function tableRequest(req, res, url, table, body, userId) {
  const params = url.searchParams
  const prefer = String(req.headers.prefer ?? '')
  const wantsObject = String(req.headers.accept ?? '').includes('vnd.pgrst.object')
  const rows = await asRole(userId, async (tx) => {
    const values = []
    const select = params.get('select')
    const types = await typesOf(tx, table)
    if (req.method === 'GET' || req.method === 'HEAD') {
      const cols = await selectList(tx, table, select, 't')
      const limit = params.get('limit') ? `limit ${Number(params.get('limit'))}` : ''
      const offset = params.get('offset') ? `offset ${Number(params.get('offset'))}` : ''
      return (
        await tx.query(
          `select ${cols} from public.${ident(table)} t ${where(params, values, 't', types)} ${orderBy(params, 't')} ${limit} ${offset}`,
          values,
        )
      ).rows
    }
    const returning = prefer.includes('return=representation')
      ? `returning ${select ? (await selectList(tx, table, select, 't')).replaceAll('t.', '') : '*'}`
      : ''
    if (req.method === 'POST') {
      const items = Array.isArray(body) ? body : [body]
      const keys = Object.keys(items[0])
      const tuples = items.map(
        (item) =>
          `(${keys.map((k) => cast(values.push(toParam(item[k], types[k])), types[k] ?? 'text')).join(', ')})`,
      )
      let conflict = ''
      if (params.get('on_conflict')) {
        const target = params.get('on_conflict').split(',').map(ident).join(', ')
        conflict = prefer.includes('ignore-duplicates')
          ? `on conflict (${target}) do nothing`
          : `on conflict (${target}) do update set ${keys.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(', ')}`
      }
      return (
        await tx.query(
          `insert into public.${ident(table)} as t (${keys.map(ident).join(', ')}) values ${tuples.join(', ')} ${conflict} ${returning}`,
          values,
        )
      ).rows
    }
    if (req.method === 'PATCH') {
      const sets = Object.entries(body)
        .map(
          ([k, v]) =>
            `${ident(k)} = ${cast(values.push(toParam(v, types[k])), types[k] ?? 'text')}`,
        )
        .join(', ')
      return (
        await tx.query(
          `update public.${ident(table)} t set ${sets} ${where(params, values, 't', types)} ${returning}`,
          values,
        )
      ).rows
    }
    if (req.method === 'DELETE') {
      return (
        await tx.query(
          `delete from public.${ident(table)} t ${where(params, values, 't', types)} ${returning}`,
          values,
        )
      ).rows
    }
    throw Object.assign(new Error(`unsupported method ${req.method}`), {
      code: 'PGRST100',
    })
  })
  if (wantsObject) {
    if (rows.length !== 1) {
      return send(res, 406, {
        code: 'PGRST116',
        message: 'JSON object requested, multiple (or no) rows returned',
        details: `The result contains ${rows.length} rows`,
        hint: null,
      })
    }
    return send(res, 200, rows[0])
  }
  if (req.method !== 'GET' && !prefer.includes('return=representation')) return send(res, 201)
  return send(res, req.method === 'POST' ? 201 : 200, rows)
}

// ------------------------------------------------------------------ server
http
  .createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const url = new URL(req.url, `http://${req.headers.host}`)
    let body
    try {
      body = raw ? JSON.parse(raw) : undefined
    } catch {
      return send(res, 400, {
        code: 'PGRST102',
        message: 'Empty or invalid json',
      })
    }
    const bearer = (req.headers.authorization ?? '').replace(/^Bearer /, '')
    const userId = accessTokens.get(bearer) ?? null
    const logged =
      body && typeof body === 'object' && 'password' in body
        ? JSON.stringify({ ...body, password: '***' })
        : raw
    console.log(`${req.method} ${url.pathname}${url.search} ${logged.slice(0, 300)}`)

    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true })
      if (url.pathname === '/demo/mail') return send(res, 200, { mails: MAILBOX })
      if (url.pathname.startsWith('/auth/v1/')) return await auth(req, res, url, body, bearer)
      if (url.pathname === '/v1/messages' && req.method === 'POST') return claude(req, res, body)
      const fn = /^\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1]
      if (fn) return await rpc(res, fn, body, userId)
      const table = /^\/rest\/v1\/(\w+)$/.exec(url.pathname)?.[1]
      if (table) return await tableRequest(req, res, url, table, body, userId)
      return send(res, 404, {
        msg: `stand-in: no handler for ${req.method} ${url.pathname}`,
      })
    } catch (error) {
      const code = error.code ?? 'XX000'
      console.log(`ERROR ${code} ${error.message}`)
      return send(res, STATUS[code] ?? 400, {
        code,
        message: error.message,
        details: error.detail ?? null,
        hint: error.hint ?? null,
      })
    }
  })
  .listen(PORT, '127.0.0.1', () => console.log(`stand-in ready on http://127.0.0.1:${PORT}`))
