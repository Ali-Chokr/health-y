# Health-y

A modern, privacy-first medication adherence and health informatics platform that helps patients track prescriptions, log doses, and access verified health information. See `healthyplan.md` for the broader product vision.

<!-- Badges: CI / build / tests — replace with actual badges after first CI run -->

## Table of Contents
- Quick Start
- Scripts & Commands
- Architecture Overview
- Folder Structure
- Environment Variables
- Database & Migrations
- Styling & Conventions
- Testing
- Troubleshooting & FAQ
- Roadmap

## Quick Start (developer)

Windows (PowerShell):

```powershell
git clone <repo-url>
cd health-y/client
cp .env.example .env.local
npm ci
npm run dev
```

Unix / macOS:

```bash
git clone <repo-url>
cd health-y/client
cp .env.example .env.local
npm ci
npm run dev
```

Open http://localhost:5173 after the client starts. Pages are rendered on the server, in development too.

To run the production build locally:

```bash
npm run build
npm run start   # http://localhost:3000 (set PORT to change it)
```

**Supabase Auth setting:** in Supabase → Authentication → URL Configuration, add `http://localhost:5173/auth/confirm` (and later `https://<your-domain>/auth/confirm`) to **Redirect URLs**. Sign-up confirmation emails link there.

## Scripts & Commands

Run in `client/`:

- `npm run dev` — start the dev server (server rendering + hot reload)
- `npm run build` — production build into `build/` (`build/client`: static files, `build/server`: the server)
- `npm run start` — run the production build with Node
- `npm run lint` — ESLint
- `npm run test` — unit tests
- `npm run type-check` — generates route types, then runs TypeScript checks
- `npm run smoke:supabase` — read-only supabase smoke test
- `npm run smoke:supabase:full` — end-to-end smoke (local credentials required)

## Architecture Overview

Three layers:

1. **Presentation:** React + TypeScript with React Router in framework mode (on Vite), React Query, Tailwind CSS + CSS Modules.
   - Every page is rendered on the server first (indexable by search engines, fast on slow phones), then becomes interactive in the browser.
   - Account pages fetch their data in the browser with React Query.
2. **Business logic:**
   - Auth runs on the server. The Supabase session lives in cookies (`@supabase/ssr`). Middleware in `client/src/root.tsx` verifies it once per request. Sign-in, sign-up and sign-out are server actions.
   - Anything involving more than one party (bookings, renewals, orders, consents) runs in server functions (Postgres functions or Edge Functions), never as direct table writes from the browser. See [server/supabase/README.md](server/supabase/README.md).
3. **Data:** Supabase (Postgres) with Row Level Security on every table. Planned: PostGIS for distance search, pgvector for the search assistant.

See `healthyplan.md` for the full product and architecture roadmap.

## Folder Structure

- `client/` — React application
  - `src/root.tsx` — the HTML document, app providers, auth middleware
  - `src/routes.ts` — every URL the app answers
  - `src/pages/` — page route modules (UI, plus their `loader`/`action`)
  - `src/routes/` — route modules without their own UI (account guard, auth endpoints, 404)
  - `src/features/` — feature code (auth, prescriptions, dose logs, medications)
  - `*.server.ts` — server-only code; never sent to the browser
  - `scripts/` — helper scripts (smoke checks, CI helpers)
- `server/` — Supabase migrations and seeds

## Environment Variables

Do NOT commit secrets. Env vars used locally (`client/.env.local`, see `client/.env.example`):

- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase anon/public key
- `SMOKE_EMAIL` / `SMOKE_PASSWORD` — local creds for smoke tests (keep private)
- `PORT` — port for `npm run start` (default 3000)

`VITE_` variables are public values built into the app, so they must be set when you run `npm run build`.

## Database & Migrations

Migrations and seeds are stored under `server/supabase/migrations` and `server/supabase/seeds`.

Current schema highlights:

- `profiles` — one row per authenticated user, synced from `auth.users`
- `medications` — public reference data used by the medication picker
- `prescriptions` — user-specific medication schedules
- `dose_logs` — adherence records for taken / missed / skipped doses
- `audit_log` — append-only record of sensitive actions, written only by server functions

The initial schema also enables RLS on every table and creates an idempotent trigger that inserts or updates a `profiles` row when a user signs up. Migration `002` adds the `private` schema and the audit log for server functions. It also hardens 001: profile emails can no longer be changed from the API, and dose logs must point at the user's own prescription.

Typical local workflow:

```bash
supabase start
supabase db reset
supabase db push
```

If you are using direct SQL instead of the Supabase CLI, apply the files in `server/supabase/migrations/` in order (`001`, then `002`), then seed data from `server/supabase/seeds/seed.sql`.

Recommended checks when changing schema:

- Keep migrations idempotent where possible (`create table if not exists`, `create or replace function`, `drop trigger if exists`).
- Re-run the smoke tests after any schema or policy change.
- Verify RLS policies still allow the expected authenticated user flows.

## Styling & Conventions

- Tailwind is used for utility classes; CSS Modules are used for component-scoped styles.
- `client/src/styles/globals.css` must only contain `:root` tokens and Tailwind directives. CI enforces this rule.
- Shared primitives live under `client/src/components/primitives/`.

## Testing

- Unit tests: `npm run test`
- CI: `npm run test -- --ci` is run by the GitHub Actions workflow

## Troubleshooting & FAQ

**My dropdown options are blank or hard to read.**

- Confirm `client/src/styles/globals.css` only contains tokens and Tailwind directives.
- Check that the component styles are coming from CSS Modules or Tailwind classes, not old global selectors.

**`globals.css` keeps growing.**

- Move feature-specific styling into `*.module.css` files or `client/src/components/primitives/`.
- The CI globals check will fail if non-token content is added back.

**Smoke tests fail with auth or profile errors.**

- Re-check Supabase credentials and confirm the profile trigger exists in `server/supabase/migrations/001_initial_schema.sql`.
- Make sure the schema has been reset or pushed after migration changes.

**On Windows, every test fails with `Cannot read properties of undefined (reading 'config')`.**

- Your terminal's path starts with a lowercase drive letter (`d:\Projects\...`). Vitest then loads itself twice, once from `d:` and once from `D:`.
- Open the terminal at `D:\Projects\health-y\client` (uppercase), e.g. `cd D:\Projects\health-y\client`, and run `npm run test` again. CI on Linux isn't affected.

**`npm run test -- --ci` does not work locally.**

- This repository uses Vitest; run `npm run test` for local checks.
- CI uses the same test command through the workflow.

## Roadmap

This project follows the phases described in `healthyplan.md`:

1. Day 0 foundation
- React + Vite app setup
- Supabase auth, schema, and RLS
- CI checks and smoke tests

2. Prescription tracking MVP
- Auth flows
- Add/edit prescriptions
- Log doses and review adherence

3. Notifications and automations
- Scheduled checks for missed doses
- Edge Function / notification integration

4. Health informatics and AI support
- Curated medication and health info hub
- Symptom-routing assistant
- Semantic resource matching with pgvector

Update this section as milestones change. Keep the detailed long-form plan in `healthyplan.md`.

---

This README is a living document — update sections as the project evolves. See `/docs` for longer guides (recommended once README grows).
