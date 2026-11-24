// `npm run demo`: the app with fictional data, on this computer only.
// Builds the app, starts the Supabase stand-in (server/local/stand-in.mjs) with the demo accounts,
// then serves the app. Nothing reaches your Supabase project or Claude: their keys are blanked.
// Everything is in memory; stopping (Ctrl+C) resets it.
//
// Options: --no-build (reuse the last build), --port <app port, default 3000>
import { spawn } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'

const { values: options } = parseArgs({
  options: {
    'no-build': { type: 'boolean', default: false },
    port: { type: 'string', default: '3000' },
  },
})
const CLIENT = join(import.meta.dirname, '..')
const SERVER = join(CLIENT, '..', 'server')
const LOGS = join(CLIENT, 'logs')
const APP_PORT = Number(options.port)
const STAND_IN_PORT = 54399
const APP_URL = `http://localhost:${APP_PORT}`

const children = []
let stopping = false
function stop(code = 0) {
  stopping = true
  for (const child of children) if (child.exitCode === null) child.kill()
  process.exit(code)
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

function fail(message) {
  console.error(`\n✖ ${message}`)
  stop(1)
}

// Free when nothing answers there. (Trying to listen isn't enough on Windows: a server on every
// interface doesn't stop another one from listening on 127.0.0.1.)
const portFree = (port) =>
  new Promise((resolve) => {
    const socket = connect({ port, host: '127.0.0.1' })
    socket.setTimeout(1000)
    socket.once('connect', () => {
      socket.destroy()
      resolve(false)
    })
    socket.once('timeout', () => {
      socket.destroy()
      resolve(false)
    })
    socket.once('error', () => resolve(true))
  })

/** Runs a command to completion; its output is shown only if it fails. */
function run(command, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      shell: process.platform === 'win32',
    })
    let output = ''
    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    child.on('exit', (code) => {
      if (code !== 0) console.error(output)
      resolve(code ?? 1)
    })
  })
}

/** Starts a long-running Node process, writing its output to logs/<name>.log. */
function start(name, args, { cwd, env, onLine }) {
  const log = createWriteStream(join(LOGS, `${name}.log`))
  const child = spawn(process.execPath, args, {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.push(child)
  for (const stream of [child.stdout, child.stderr]) {
    stream.pipe(log, { end: false })
    createInterface({ input: stream }).on('line', (line) => onLine?.(line))
  }
  // Ctrl+C reaches the children too: give the launcher's own handler a moment to run first.
  child.on('exit', (code) => {
    setTimeout(() => {
      if (!stopping) fail(`The ${name} stopped (exit code ${code}). See client/logs/${name}.log.`)
    }, 300)
  })
  return child
}

async function waitFor(url, seconds) {
  for (let i = 0; i < seconds * 4; i += 1) {
    try {
      const response = await fetch(url)
      if (response.ok) return true
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  return false
}

// ------------------------------------------------------------------ checks
if (!existsSync(join(SERVER, 'node_modules', '@electric-sql', 'pglite'))) {
  fail('The stand-in needs the server packages. Run `npm ci` in server/ once, then try again.')
}
const standInUp = async () => {
  try {
    return (await fetch(`http://127.0.0.1:${STAND_IN_PORT}/health`)).ok
  } catch {
    return false
  }
}
if (!(await portFree(APP_PORT)) && (await standInUp())) {
  console.log(
    `A demo is already running at ${APP_URL}. To restart it, stop it first (Ctrl+C in its terminal).`,
  )
  process.exit(0)
}
for (const [port, what] of [
  [STAND_IN_PORT, 'the Supabase stand-in'],
  [APP_PORT, 'the app'],
]) {
  if (!(await portFree(port))) {
    fail(
      `Port ${port}, needed for ${what}, is already in use. Stop whatever uses it (another demo, or npm run start), then try again.`,
    )
  }
}
mkdirSync(LOGS, { recursive: true })

// ------------------------------------------------------------------ build
if (!options['no-build'] || !existsSync(join(CLIENT, 'build', 'server', 'index.js'))) {
  console.log('Building the app…')
  if ((await run('npm', ['run', 'build'], CLIENT)) !== 0) fail('The build failed (see above).')
}

// ------------------------------------------------------------------ stand-in
console.log('Starting the Supabase stand-in (migrations and demo data, about 10 seconds)…')
start(
  'demo-stand-in',
  [
    join(SERVER, 'local', 'stand-in.mjs'),
    '--port',
    String(STAND_IN_PORT),
    '--admin',
    'admin@example.com',
    '--setup',
    join(SERVER, 'local', 'demo-data.sql'),
  ],
  {
    cwd: SERVER,
    env: process.env,
    onLine: (line) => {
      // The stand-in doesn't send email: show the links here instead.
      const mail = /^MAIL to=(\S+) subject="([^"]*)" link=(\S+)$/.exec(line)
      if (mail) console.log(`\n✉  Email to ${mail[1]}: ${mail[2]}\n   ${mail[3]}\n`)
      const none = /^NO MAIL to=(\S+):/.exec(line)
      if (none) console.log(`\n✉  No email: no demo account uses ${none[1]}\n`)
    },
  },
)
if (!(await waitFor(`http://127.0.0.1:${STAND_IN_PORT}/health`, 120)))
  fail('The stand-in did not start. See client/logs/demo-stand-in.log.')

// ------------------------------------------------------------------ app
start(
  'demo-app',
  [join(CLIENT, 'node_modules', '@react-router', 'serve', 'bin.js'), './build/server/index.js'],
  {
    cwd: CLIENT,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(APP_PORT),
      HEALTH_Y_DEMO: '1', // the "Démo" banner and the demo's inbox page
      SUPABASE_URL: `http://127.0.0.1:${STAND_IN_PORT}`,
      SUPABASE_ANON_KEY: 'demo-anon-key',
      // Blank, so keys set in this terminal are never used by the demo.
      SUPABASE_SERVICE_ROLE_KEY: '',
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_ANON_KEY: '',
      ANTHROPIC_API_KEY: '',
    },
    onLine: (line) => {
      if (/error/i.test(line) && !/^(GET|POST) /.test(line)) console.log(`app: ${line}`)
    },
  },
)
if (!(await waitFor(APP_URL, 60))) fail('The app did not start. See client/logs/demo-app.log.')

console.log(`
  Health-y demo running at ${APP_URL}

  This is NOT your Supabase project: your real accounts aren't here. For those, use npm run dev.

  Demo accounts (password: right-password)
    pat@example.com    patient: two medications, a week of doses, a booking waiting for the clinic
    admin@example.com  admin, and staff of the clinic Pat booked and of a partner pharmacy (/portal)

  - Fictional data, in memory: Ctrl+C stops the demo and erases everything, new accounts included.
  - Emails aren't sent. Read them at ${APP_URL}/demo/inbox (their links also appear here).
  - New accounts must confirm their email first, as with Supabase: the link is in the inbox.
  - The search assistant uses keyword matching (no Claude key in the demo).
  - Logs: client/logs/demo-app.log and client/logs/demo-stand-in.log
`)
