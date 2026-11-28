# Health-y

Health-y helps people in Montréal find the right health care near them and understand their health information, without needing an account. With a free account they also get prescription reminders, online booking at partner clinics, prescription renewals, and medication orders from partner pharmacies.

French first, English second. The product plan, the decisions behind it and the go-live checklist are in [healthyplan.md](healthyplan.md).

> **The data is fictional.** Every clinic, pharmacy, health article and appointment slot in `server/supabase/seeds/` is made up: names end in "(démo)", phone numbers are 514-555-01xx, websites are on example.org. Replace it with real, reviewed data before launch (see [Removing the demo data](#removing-the-demo-data) and the go-live checklist in [healthyplan.md](healthyplan.md#10-go-live-checklist)).

## What the app does

| Area | Who | What |
|---|---|---|
| Care Finder (`/find`, `/providers/:id`) | everyone | Search by kind of care near a postal code, a borough or your location. Filters: distance, public or private, cost coverage, open now, language, wheelchair access, accepts new patients, online booking. List and map, contact details, links to official Quebec services, "report a mistake". |
| Health information (`/info`) | everyone | Topic and medication pages in French and English, each linking to a matching search, and a "which professional do I need?" guide. |
| Search assistant (`/assistant`) | everyone (rate-limited) | Describe your situation. Emergency signs are checked first and show 911, 988, the Poison Centre and 811. Otherwise it suggests kinds of care, using Claude, or keyword matching when Claude isn't set up. |
| My Health (`/me`) | account | Prescriptions with dose times, today's doses, adherence, missed-dose and running-low reminders, saved places, appointments, renewals and orders, notifications, privacy (consents, data export, account deletion). |
| Booking | account + partner clinic | Book a slot the clinic published; the clinic confirms or declines it. |
| Renewals and orders | account + partner clinic or pharmacy | Ask the clinic to confirm a prescription, request renewals (automatically when supply runs low, if the patient allows it), and order from a partner pharmacy for pickup or delivery. Pending requests and orders can be cancelled. Only clinic-confirmed prescriptions can be renewed or ordered. |
| Partner portal (`/portal`) | verified clinic and pharmacy staff | Manage the listing, hours and services, time slots, bookings, confirmation and renewal requests, and orders. |
| Admin (`/admin`) | admins | Review "report a mistake" submissions and requests to manage a listing. |

## Quick start

You need Node.js 22 or newer (24 recommended; CI and the container image use 24). The demo needs nothing else. The real setup also needs a Supabase project; for real patient data, use the Canada (Central) region.

### Just looking? Run the demo

The demo runs the app against a local stand-in for Supabase, with every migration and the demo data. Everything stays on your computer, and it doesn't use your Supabase project or Claude. So your real accounts aren't in it: for those, run the app with your project (below). A banner on every page says when you're in the demo.

```bash
cd server && npm ci && cd ../client && npm ci   # once
npm run demo                                     # in client/; then open http://localhost:3000
```

- **Accounts:** `pat@example.com` (a patient with medications, a week of doses and a booking) and `admin@example.com` (an admin who also runs the clinic Pat booked and a partner pharmacy). The password for both is `right-password`.
- **Emails aren't sent:** read them at http://localhost:3000/demo/inbox (the banner links there); they also appear in the terminal. Open their links in the browser you made the request from.
- **New accounts** have to confirm their email before signing in, as with Supabase's default settings. The link is in the demo's inbox.
- **Search assistant:** it uses keyword matching, since the demo has no Claude key.
- **Data:** everything is in memory. Ctrl+C stops the demo and erases everything, new accounts included.
- **Rebuild:** `npm run demo -- --no-build` skips the build. Logs are in `client/logs/`.

### 1. Set up the database

In the Supabase SQL editor, run each file in [server/supabase/migrations/](server/supabase/migrations/) in order, from `001` to `013`. Skip any you've already applied.

Then load the demo data, in this order:

1. `seeds/seed.sql`: medications.
2. `seeds/synthetic_directory.sql`: about 300 fictional clinics, pharmacies and hospitals across the island, 19 of them partners.
3. `seeds/info_hub.sql`: health topics and medication pages.
4. `seeds/synthetic_slots.sql`: appointment slots at the partner clinics for the next 14 days. Run it again later to move the dates forward.

In the Supabase dashboard:

- **Authentication → URL Configuration → Redirect URLs:** add `http://localhost:5173/auth/confirm`, and later `https://<your-domain>/auth/confirm`. Sign-up confirmation and password reset emails link there.
- **Authentication → Emails:** Supabase's built-in email service only sends to members of your Supabase team, and only a few emails an hour. That's enough to try sign-up and "Forgot your password?" with your own address. Before anyone else signs up, set up your own email provider under SMTP Settings. The default email templates work as they are, but their links only work in the browser that asked for them. To make the reset link work on any device, change the link in the "Reset password" template to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset`, with the Site URL set to the app's address. People then land on their account page after the reset, not on the page they were going to.
- **Cron:** check that the jobs `health-y-dose-reminders` (every 15 minutes) and `health-y-supply-alerts` (daily, 13:00 UTC) exist. Migration 006 creates them only if the `pg_cron` extension is available. If they're missing, enable `pg_cron` (Database → Extensions), then run the `do $$ … $$` block that schedules them, near the end of `006_my_health.sql`.

### 2. Run the app

```bash
cd client
cp .env.example .env.local   # then set SUPABASE_URL and SUPABASE_ANON_KEY
npm ci
npm run dev                  # http://localhost:5173
```

Pages are rendered on the server, in development too.

To run the production build: `npm run build`, then `npm run start:local` (reads `.env.local`) or `npm run start` (reads the environment). Both listen on http://localhost:3000; set `PORT` to change that.

### 3. Try the account features

- **Become an admin.** Sign up in the app, then run this in the SQL editor:
  ```sql
  insert into public.user_roles (user_id, role)
  select id, 'admin' from auth.users where email = 'you@example.com';
  ```
- **Manage a clinic or pharmacy.** On any listing, choose "Work here? Manage this listing" and send the form. As an admin, approve the request at `/admin/claims`. You become the listing's owner, it becomes a partner, and its portal appears under `/portal`.
- **Book.** The partner clinics in the demo data have open slots. Book one from the listing page while signed in. To confirm it as the clinic, manage that clinic (as above) and open its portal.
- **Renew and order.** Add a prescription in `/me`, ask a partner clinic to confirm it, and confirm it from that clinic's portal. Then request a renewal, or order it from a partner pharmacy whose portal you manage.

## Environment variables

Set them in `client/.env.local` for development (see [client/.env.example](client/.env.example)). Never commit real values.

| Variable | Needed | What for |
|---|---|---|
| `SUPABASE_URL` | yes | Your Supabase project's URL. |
| `SUPABASE_ANON_KEY` | yes | The project's public (anon) key. |
| `SUPABASE_SERVICE_ROLE_KEY` | no | Lets people delete their account from `/me/privacy`. Keep it secret; it stays on the server. |
| `ANTHROPIC_API_KEY` | no | Turns on Claude for the search assistant. Without it the assistant uses keyword matching. |
| `ASSISTANT_MODEL` | no | The Claude model for the assistant. Default: `claude-opus-5-5`. |
| `PORT` | no | Port for `npm run start` (default 3000). |
| `SMOKE_EMAIL`, `SMOKE_PASSWORD` | no | Test account for `npm run smoke:supabase:full`. |

The server reads all of them when it starts, and none are built into the browser code, so changing one only needs a restart, not a rebuild. The old `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` names still work.

## Scripts

In `client/`:

| Command | Does |
|---|---|
| `npm run dev` | Development server with server rendering and hot reload. |
| `npm run build` | Production build into `build/` (`build/client`: static files, `build/server`: the server). |
| `npm run start`, `npm run start:local` | Run the production build; `start:local` loads `.env.local` first. |
| `npm run lint` | ESLint. |
| `npm run type-check` | Generates the route types, then runs TypeScript. |
| `npm run test` | Unit tests (Vitest). |
| `npm run test:e2e` | End-to-end checks (see [Testing](#testing)). Needs bash and curl (Git Bash on Windows). |
| `npm run demo` | The app with demo data on a local Supabase stand-in (see [Run the demo](#just-looking-run-the-demo)). |
| `npm run smoke:supabase`, `npm run smoke:supabase:full` | Check a real Supabase project (read-only, or with a test account). |

In `server/`:

| Command | Does |
|---|---|
| `npm test` | Applies every migration to a real Postgres running inside Node (PGlite), then tests the access rules and server functions. No Docker or Supabase project needed. |
| `npm run stand-in` | Starts only the local Supabase stand-in used by the demo and the end-to-end checks (`local/stand-in.mjs`). |
| `npm run seed:generate` | Regenerates `004_reference_data.sql` and `seeds/synthetic_directory.sql` from `seeds/generate-synthetic.mjs`. Add `-- --check` to only check they're up to date (CI does). |

## Architecture

```
Browser ── pages and forms ──▶ Node app server (React Router) ──▶ Supabase Postgres
                                       │                           (RLS, server functions, pg_cron)
                                       └──▶ Claude API (search assistant only)
```

- **One app server.** React Router in framework mode renders every page on the server, then the page becomes interactive in the browser. Reads go through route `loader`s and changes through `action`s, both on the server; the browser never talks to Supabase directly. Forms work before JavaScript has loaded.
- **Sign-in** uses Supabase Auth, with the session in httpOnly cookies (`@supabase/ssr`). Middleware in `client/src/root.tsx` checks the session once per request and picks the language. For a forgotten password, `/auth/forgot` emails a link that goes through `/auth/confirm` to `/auth/reset`. It gives the same answer whether or not the address has an account, and it's rate-limited. Saving the new password signs out the account's other sessions.
- **Business rules live in Postgres.** Row Level Security is on for every table. Anything involving another party (bookings, listing claims, confirmations, renewals, orders, consents) goes through a server function, which in one transaction checks permission and the current status, changes the data, writes the append-only `audit_log`, and creates the notifications. See [server/supabase/README.md](server/supabase/README.md).
- **Scheduled jobs** (`pg_cron`): missed-dose reminders every 15 minutes, and a daily running-low check. That check also sends renewal requests to clinics the patient has allowed to receive them.
- **Notifications** are in-app (the Notifications page, with a count in the header). Email or SMS can be added later on top of the `notifications` table.
- **Search** computes distance from latitude and longitude (no PostGIS), with accent-insensitive text matching, in `search_providers`.
- **Search assistant.** Fixed rules check for emergency signs first, without AI. Otherwise the server removes identifiers (emails, phone numbers, health card numbers, postal codes) and asks Claude to choose from the catalogue of kinds of care, with a JSON schema for the answer. If Claude isn't set up, refuses or fails, keyword matching takes over. What people type is never stored or logged.
- **Languages.** French (default) and English, in typed dictionaries under `client/src/i18n/messages/`: a missing translation is a type error. The choice is kept in a cookie. Dates and times are shown in Montréal time.

## Folder structure

```
client/
  src/root.tsx          HTML document, middleware (session, language), error page
  src/routes.ts         every URL the app answers
  src/pages/            pages: their UI plus their loader and action
  src/routes/           routes without a page (account guard, sign-in callbacks, language, data export, 404)
  src/features/         code per feature; *.server.ts files run only on the server
  src/components/       layout and shared UI (components/ui)
  src/i18n/             French and English messages, formatting helpers
  src/utils/            settings, Supabase clients, rate limiting, time helpers
  scripts/              the demo launcher, Supabase smoke check, CI helper
  Dockerfile            the production image (Cloud Run)
  e2e/                  end-to-end checks (checks/), their runner and starting data
server/
  supabase/migrations/  the database, applied in order
  supabase/seeds/       demo data and its generator
  tests/                database tests
  local/                the local Supabase stand-in, and the demo accounts' data
  supabase/config.toml  Supabase CLI settings for the deploy pipeline
docs/                   deployment setup
.github/workflows/      CI/CD (ci-cd.yml) and the one-time "Mark migrations as applied"
```

## Database

| Migration | Adds |
|---|---|
| `001_initial_schema` | Profiles, medications, prescriptions, dose logs. |
| `002_server_logic_foundation` | The `private` schema, the append-only `audit_log`, hardening of 001. |
| `003_care_finder` | Admin roles, kinds of care, boroughs, providers, services, opening hours, search, listing reports. |
| `004_reference_data` | The kinds of care, Montréal boroughs and postal areas (generated). |
| `005_info_hub` | Health topics and medication pages, with sources and review dates. |
| `006_my_health` | Dose times, schedule and adherence, notifications, saved places, reminder jobs, data export. |
| `007_partners_booking` | Requests to manage a listing, partner staff, portal functions, appointment slots and booking. |
| `008_renewals_orders` | Clinic-confirmed prescriptions, consents, renewal requests, medication orders, running-low alerts to clinics. |
| `009_confirmation_needs_clinic` | A confirmed prescription goes back to "entered by the patient" if the confirming clinic's listing is deleted. |
| `010_my_bookings_and_service_details` | Patients keep seeing the time of the slots they booked (before, a booked slot disappeared and the appointment was listed as past). The API no longer shows who created a slot. Each place can describe each of its services in French and English, from the portal. Run `seeds/synthetic_directory.sql` again afterwards to get the demo descriptions. |
| `011_log_doses_early` | A dose can be marked taken or skipped at any time on its day, not only from 12 hours before it's due. |
| `012_adherence_counts_logged_doses` | Adherence counts a dose as soon as it's logged, even before its time. A dose not logged still counts only an hour after it was due, as missed. |
| `013_cancel_requests` | Patients can cancel a pending confirmation or renewal request. The daily job no longer sends a new automatic renewal request in the same low-supply period after one was cancelled, declined or answered "appointment needed". |

How to write a migration or a server function: [server/supabase/README.md](server/supabase/README.md).

### Removing the demo data

```sql
delete from public.providers where source = 'synthetic';
```

This also removes the demo listings' services, hours, slots, bookings, saved places, renewal requests and orders. Prescriptions they confirmed go back to "entered by the patient". The demo topics in `info_hub.sql` and the medications in `seed.sql` stay until you replace them.

## Testing

- **App:** `npm run test` in `client/` (unit tests), plus `npm run lint` and `npm run type-check`.
- **Database:** `npm test` in `server/`. Every migration runs on a real Postgres, then the tests check who can read and change what, every server function, and that no internal function can be called from the API.
- **End to end:** `npm run test:e2e` in `client/` builds the app and runs it against the local Supabase stand-in (`server/local/stand-in.mjs`), then drives it with curl like a browser without JavaScript. About 200 checks cover sign-in and password reset, search, the information hub, My Health, booking, the partner portal, renewals and orders, and the assistant, with a Claude stand-in. Pages and logs from the last run are in `client/e2e/out/`. The checks build on each other, so run them in order. The stand-in covers only what the app uses; check real changes against a staging Supabase project too.
- **CI:** [ci-cd.yml](.github/workflows/ci-cd.yml) runs, on every pull request and push to `main`: the app checks and build, the database tests and seed check, the end-to-end checks, and the container image build.

## Deployment

On `main`, once CI passes and you approve, the same workflow applies new migrations to your Supabase project, then deploys the app to Cloud Run in Montréal. The image is built from [client/Dockerfile](client/Dockerfile). The one-time setup (GitHub environment, Supabase migration history, Google Cloud) and how to roll back are in [docs/deployment.md](docs/deployment.md). Until that setup is done, the deploy job is off.

## Troubleshooting

**On Windows, every test fails with `Cannot read properties of undefined (reading 'config')`.**
Your terminal's path starts with a lowercase drive letter (`d:\Projects\...`), so Vitest loads itself twice. Open the terminal at `D:\Projects\health-y\client` (uppercase) and run the tests again. CI isn't affected.

**The app says a required environment variable is missing.**
Check that `client/.env.local` exists and sets `SUPABASE_URL` and `SUPABASE_ANON_KEY`. `npm run start` doesn't read that file; use `npm run start:local` or set the variables in the environment.

**Password reset emails never arrive.**
If the app server log shows `password reset: email not sent (email_address_not_authorized)`, Supabase's built-in email service is still in use, and it only sends to members of your Supabase team. Set up your own email provider (Authentication → Emails → SMTP Settings). Otherwise, check the spam folder, and remember that Supabase sends at most one reset email per address per minute. To get someone back in right away, use Authentication → Users → the person → "Send password recovery" in the dashboard.

**A reset link says it has expired.**
Each link works once, for a limited time, and with the default email template only in the browser that asked for it. Ask for a new one, or change the template (see "Authentication → Emails" in the quick start).

**Search, booking or the portal fail with "function … does not exist".**
A migration is missing. Run the files in `server/supabase/migrations/` that haven't been applied yet, in order.

**The search assistant only gives keyword suggestions.**
`ANTHROPIC_API_KEY` isn't set, or calls to Claude are failing. The server logs the reason (for example `assistant: falling back to keywords (HTTP 401)`), never what the person typed.

**Smoke tests fail with auth or profile errors.**
Check the Supabase settings in `.env.local`, and that migrations 001 and 002 are applied (they create the profile trigger).
