# Health-y — Product & Architecture Plan (v2)

**Status (November 2026):** Phases 0 to 6 are built and tested against fictional Montréal data (§7). Before real people use it, the app needs real data, the legal checks in §4.4 and the go-live checklist in §10. Where the build differs from this plan, §5.5 says how and why.

## 1. Vision

Health-y helps anyone find the closest, most affordable and most trustworthy health service they need, and understand their health information, **without having to create an account**.

People who create an account get extra help managing their treatment: prescription reminders, booking with partner clinics, renewal requests, and medication pickup or delivery through partner pharmacies.

The guiding rule: **information is open to everyone; actions that touch medical records or money require an account and a verified partner on the other side.**

**Launch market: Montréal, Quebec, Canada** (administrative region 06, the island of Montréal). French first, English second. Expand across the province after launch (see §4.1).

---

## 2. Access model

| Capability | Visitor (no account) | Patient account | Partner clinic staff | Partner pharmacy staff |
|---|---|---|---|---|
| Search care providers (map, filters, contact info) | ✅ | ✅ | ✅ | ✅ |
| Health information hub | ✅ | ✅ | ✅ | ✅ |
| Search assistant (AI-guided search) | ✅ (rate limited) | ✅ | — | — |
| Save favourite providers | — | ✅ | — | — |
| Prescription tracking & dose reminders | — | ✅ | — | — |
| Book an appointment | — | ✅ (partner clinics only) | Manage slots | — |
| Request a prescription renewal | — | ✅ (partner clinics only) | Receive & answer | — |
| Order medication (pickup / delivery) | — | ✅ (partner-confirmed prescriptions only) | — | Receive & fulfil |
| Clinic / pharmacy portal | — | — | ✅ (verified) | ✅ (verified) |

The app opens on the **search page**, not a login screen. Signing in is offered only when a visitor tries something that needs an account (booking, saving, tracking).

---

## 3. Modules

### Module 1 — Care Finder (public, the core feature)

Find a health service near you and contact it.

- **What you can search for**
  - Professions and specialties: general practitioner, paediatrician, family doctor, physiotherapist, dentist, gynaecologist, psychologist, and others.
  - Services: radiography / imaging, blood tests / lab, vaccination, urgent care, pharmacy.
  - Typing an everyday word such as "physio" or "x-ray" also finds the right category.
- **Location**
  - The browser's own location (with permission), a typed address or postcode, or by moving the map.
- **Filters**
  - Distance radius.
  - Public network (hospital, CLSC, GMF) or private clinic.
  - Cost coverage: covered by RAMQ, free in the public network, or paid privately (with a note when private insurance usually reimburses it). See §4.3.
  - Open now or on a chosen day.
  - Wheelchair access, languages spoken.
  - Accepts new patients (partner clinics only).
  - Online booking available.
- **Results**
  - A list and a map, sorted by distance by default.
  - Each result shows contact details (phone, website, address, directions), opening hours, and trust signals (see §4.2).
- **Provider page**
  - Full details.
  - "Book" for partner clinics; for everyone else, the phone number and website, plus their existing online booking link if they have one.
  - Links to official Quebec services where they apply: Rendez-vous santé Québec for GP appointments, Clic Santé for vaccinations and some lab tests, and the family-doctor waiting list (GAMF) for people without a family doctor.
- **"Report a mistake"** button on every listing; reports go to an admin review queue.

### Module 2 — Health Information Hub (public)

Reliable, plain-language information.

- **Medication pages:** what it's for, common side effects, interactions and precautions. Built from Health Canada's Drug Product Database (open data, in French and English) and the RAMQ list of medications covered by the public drug plan, with the source and last-updated date shown on the page.
- **Condition and topic pages:** what it is, when to see someone, and which kind of professional to see. Each page links into the Care Finder with the matching filter already set (for example "Knee pain" → physiotherapist / sports doctor).
- **"Which professional do I need?" guides** for common situations.
- **Every page shows:** its sources, the date it was last reviewed, and a notice that it doesn't replace medical advice.

### Module 3 — Search Assistant (AI, public)

Helps people turn a description of their situation into the right search, without diagnosing.

- The user describes their need in everyday words. The assistant suggests which kind of professional or service fits and opens the Care Finder with those filters.
- **Emergency first:** before anything else, it checks for emergency warning signs (chest pain, stroke signs, breathing difficulty and so on). If it finds one, it shows **911** and does nothing else. For anything unclear, it points to **Info-Santé 811** (nurse advice line; Info-Social is option 2).
- **No diagnosis, no medication advice.** It only routes people to the right search. Health Canada can treat software that diagnoses as a medical device, so keeping it a routing tool avoids that (still to be confirmed).
- **Privacy:** don't send account information to the AI service. Strip anything that identifies the person, and don't keep anyone's requests.
- **Matching:** the AI (Claude) chooses only from the catalogue of kinds of care, and its answer must follow a fixed format. If the AI isn't available, keyword matching takes over.
- **Runs on the app server**, so the AI service's API key never reaches the browser.
- **Rate-limited:** 10 requests an hour for visitors, 30 for account holders.

### Module 4 — My Health (account)

- **Prescriptions:** add, edit, end and archive prescriptions. Each one has a source:
  - `self_entered`: typed in by the patient. Used for reminders only.
  - `partner_confirmed`: issued or confirmed by a partner clinic. Needed for renewals and orders.
- **Dose schedule and reminders:**
  - the patient logs each dose as taken, missed or skipped;
  - a scheduled database job (`pg_cron`) spots missed doses and sends a reminder (email, web push, later SMS);
  - adherence summary and history.
- **"Running low" warnings** based on the prescription's end date or the amount supplied.
- **Saved providers** and appointment history.
- **Privacy controls:**
  - see which clinics can access what;
  - withdraw that access at any time;
  - export or delete all your data.

### Module 5 — Booking (account + partner clinic)

- Partner clinics publish their available time slots (or later sync them from their existing booking software).
- **Patients:** book, cancel or reschedule, and get confirmation and reminder messages.
- **Clinics:** confirm or decline bookings and see their day's schedule in the portal.
- Clinics that aren't partners never get booking inside the app; patients see their contact details and existing booking link instead.

### Module 6 — Renewals & Medication Orders (account + partners)

This is two separate steps, matching who actually does what in healthcare:

1. **Renewal (clinic).**
   - When a `partner_confirmed` prescription is close to running out, the patient is notified first.
   - If the patient has given consent, the clinic that prescribed it is alerted too.
   - The clinic can renew the prescription, ask for an appointment, or decline.
   - In Quebec, pharmacists can also extend a prescription in some situations, so a renewal request can go to the patient's partner pharmacy when that's allowed.
2. **Fulfilment (pharmacy).**
   - With a valid renewed prescription, the patient chooses a partner pharmacy and **pickup** or **delivery**.
   - The pharmacy checks the prescription and prepares it.
   - Delivery is done by the pharmacy or its licensed courier, never by Health-y.

Anti-fraud rules:
- Orders are only possible for `partner_confirmed` prescriptions, so a patient can't order something they typed in themselves.
- Clinic and pharmacy accounts are checked against official professional registers before they're activated.
- Every action on a prescription or order is written to a permanent, unchangeable log.
- Pickup comes first; delivery is added later and only where local rules allow it.

### Partner Portal (clinic & pharmacy staff)

- **Onboarding:** claim an existing listing, prove you're the professional or organisation, and add staff accounts with roles.
- **Manage the listing:** hours, services, languages, accessibility, accepting new patients.
- **Bookings, renewal requests and orders,** each as a queue to work through.
- **Every action is logged** in the audit log.

---

## 4. Key decisions & constraints

### 4.1 Launch region: Quebec, Canada

**Launch region: Montréal (06), the island of Montréal.** Expand across the province once the data is good (Laval and the South Shore are the natural next step). Store a `region_code` on every listing so new regions are just more data.

**Launching in Montréal:**
- **Public facilities:** cover the whole island from open data (hospitals, CLSC, GMF across the island's five CIUSSS).
- **Private clinics:** Montréal has too many to add by hand at once. Start with **a few neighbourhoods (boroughs) and three service types**: physiotherapy, imaging and blood tests / labs. Then grow borough by borough, helped by clinics claiming their own listings.
- **English matters more here than elsewhere in Quebec.** A large share of Montrealers speak English or other languages, so treat English as a full second language, not an afterthought. "Languages spoken" is a key filter.
- **Hosting is local:** Supabase's Canada (Central) region is in Montréal.

**Language.** Quebec's Charter of the French Language requires commercial websites and apps offered in Quebec to be available in French, with French at least as prominent as any other language. So:
- French is the default language and English is second;
- the translation setup (i18n) is built in Phase 0, not added later;
- all content, emails and notifications exist in both languages.

**Provider data sources.** Check each source's licence and terms of use before importing anything.

| Need | Candidate source | Notes |
|---|---|---|
| Public network facilities (hospitals, CLSC, GMF, etc.) | Health ministry (MSSS) and Santé Québec datasets on Données Québec (donneesquebec.ca) | Open data; the base layer for "public" services |
| GP appointments | Rendez-vous santé Québec (RVSQ) | Link to it; don't rebuild it |
| Doctor checks | Collège des médecins du Québec public directory | Use to check individual doctors; bulk copying probably not allowed |
| Doctor RAMQ status | RAMQ's published lists of non-participating and opted-out doctors | Drives the coverage filter for doctors |
| Other professionals (physiotherapy, psychology, pharmacy, medical imaging, etc.) | Public directories of each professional order (e.g. OPPQ, Ordre des psychologues, Ordre des pharmaciens) | Use to check individuals; bulk reuse usually needs permission |
| Private clinics (physio, imaging, labs, dental) | Partners listing themselves + manual curation + user reports | **No complete open dataset exists. This is the biggest data gap.** |
| Address → coordinates | Adresses Québec (government service), or Nominatim / OpenStreetMap | Cache the results |

Plan real time for curation: before launch, manually add the private physiotherapy, imaging and lab clinics in the launch region, then let clinics claim and maintain their own listings.

### Why Quebec is a good fit

- Many Quebecers don't have a family doctor, so "where can I actually get care near me?" is a real, everyday question.
- Official tools exist (RVSQ, GAMF, 811, Clic Santé), but they're spread across separate sites. Health-y can be the single place that links them together.
- Physiotherapy, psychology and imaging are split between a free public network with waiting lists and paid private clinics. That's exactly what the public/private and coverage filters are for.

### 4.2 Trust signals instead of star ratings

"Reliable" is shown using objective, checkable information, not public reviews:
- ✔ Checked against the official professional register.
- Cost coverage / reimbursement status.
- "Last updated" date and data source.
- Partner badge: the clinic manages its own listing.
- Accessibility, languages, accepts new patients.

Patient reviews are **out of scope** for now. The codes of ethics of Quebec's professional orders limit testimonials and comparisons in professionals' advertising, so a review feature needs legal advice and a moderation plan first.

### 4.3 "Affordable" in Quebec

Coverage depends on the **service**, not just the clinic, so it's stored per service (see `provider_services` in §6).

| Service type | Free / covered | Paid |
|---|---|---|
| Doctors (GP, paediatrician, specialists) | Doctors taking part in RAMQ: insured services covered with the health card | Non-participating or opted-out doctors bill the patient directly |
| Physiotherapy, psychology, occupational therapy, etc. | Public network (hospital, CLSC): free, often with a waiting list | Private clinics: paid, often reimbursed by private or group insurance |
| Imaging and labs | Public hospitals: covered, often with a wait; some exams are also covered in private clinics | Other private exams are paid |

Filters shown to users: **"Covered by RAMQ / public network"**, **"Private — usually reimbursed by insurance"**, **"Private — paid"**. Show prices only when a partner clinic publishes them itself. Never guess prices.

### 4.4 Quebec compliance checklist (confirm with a lawyer before going live)

- **Law 25 (Quebec's private-sector privacy law):**
  - name a person in charge of protecting personal information and publish their contact details;
  - publish a clear privacy policy;
  - get express consent before collecting health information;
  - make the most private option the default setting;
  - do a **privacy impact assessment** before launching and before sending personal information outside Quebec;
  - keep a record of privacy incidents and report serious ones to the Commission d'accès à l'information (CAI).
- **Hosting:**
  - keep patient data in Canada: Supabase's Canada (Central) region, which is in Montreal (check that it's available on your plan);
  - outside services that get personal data (AI, email, SMS, maps) count as sending data out, so send them as little as possible and include them in the privacy assessment.
- **Health-information law:** Quebec's 2023 law on health and social services information applies to health organisations, and some partner clinics may fall under it. Agree on how prescription data is shared with them before Phase 5.
- **Health Canada:** software that diagnoses can be regulated as a medical device. The assistant stays a routing tool.
- **Pharmacy rules:**
  - only pharmacists can sell prescription medication, and pharmacies may deliver;
  - the patient always chooses their pharmacy freely;
  - avoid deals that pay Health-y per prescription or push patients toward one pharmacy, since pharmacists' codes of ethics restrict that;
  - confirm this with the Ordre des pharmaciens du Québec.
- **Professional advertising:** listings stay neutral and factual, with no paid ranking and no "best clinic" claims.
- **Charter of the French Language:** French-first interface and content (§4.1).

---

## 5. Architecture

### 5.1 Stack (as built)

- **App:** React 19 + TypeScript, React Router 7 in framework mode on Vite, served by Node. Every page is rendered on the server, then becomes interactive in the browser. All data goes through route loaders and actions on the server; forms work without JavaScript.
- **Styling:** Tailwind CSS 4, with colour and font tokens in `client/src/styles/globals.css`.
- **Languages:** French (default) and English, in typed message files (`client/src/i18n/`). A missing translation is a compile error.
- **Maps:** Leaflet with OpenStreetMap tiles, loaded only in the browser. Locations come from the browser (with permission), a postal code (first three characters) or a borough. Typed street addresses aren't geocoded yet.
- **Backend:** Supabase.
  - Postgres with Row Level Security on every table, and server functions for every multi-party step.
  - Distance search computed from latitude and longitude, with a bounding-box prefilter.
  - Auth, with the session in httpOnly cookies.
  - `pg_cron` for the reminder and running-low jobs.
- **AI:** Claude, through the official Anthropic SDK, called from the app server (§3, Module 3).
- **Hosting region:** Supabase Canada (Central), with patient data kept in Canada (§4.4). The Node app server also needs a host with a Canadian region, because it handles sign-in cookies and every request.
- **CI/CD:** GitHub Actions ([docs/deployment.md](docs/deployment.md)). On every change: lint, type check, unit tests and build; every migration applied to a real Postgres (PGlite), then tests of the access rules and server functions; end-to-end checks against a local Supabase stand-in; the container image build. On `main`, after approval: migrations applied with the Supabase CLI, then the app deployed to Cloud Run in Montréal.

### 5.2 Frontend routes

| Route | Access | Purpose |
|---|---|---|
| `/` | public | Search-first home page (Care Finder entry + assistant) |
| `/find` | public | Results list + map with filters (filters stored in the URL so searches can be shared) |
| `/providers/:id` | public | Provider details, contact, book (if partner) |
| `/providers/:id/book/:slotId`, `/providers/:id/claim` | account | Book a slot; ask to manage the listing |
| `/info`, `/info/professionals`, `/info/medications/:slug`, `/info/topics/:slug` | public | Information hub and "which professional do I need?" guide |
| `/assistant` | public | Search assistant |
| `/auth` | public | Sign in / sign up (opened only when needed, then returns the user to where they were) |
| `/auth/forgot`, `/auth/reset` | public; reset needs the emailed link | Forgotten password: request a link by email, then choose a new password (other sessions are signed out) |
| `/me` | patient | My Health: today's doses, adherence, reminders |
| `/me/prescriptions`, `/me/appointments`, `/me/orders`, `/me/saved`, `/me/notifications`, `/me/privacy` | patient | Prescriptions, bookings, renewals and orders, saved places, notifications, consents, export and account deletion |
| `/portal`, `/portal/:providerId/*` | partner staff | Clinic / pharmacy portal: bookings, slots, requests, orders, listing |
| `/admin/reports`, `/admin/claims` | admin | Mistake reports and requests to manage a listing |

Account pages are nested under a guard layout route (`client/src/routes/require-auth.tsx`) whose server loader redirects visitors to sign-in before anything renders. The portal checks the user is a member of that provider, and the admin pages answer "not found" to anyone who isn't an admin.

### 5.3 Roles

Roles are stored in the database (`user_roles`, `provider_members`), never read from data the browser sends. Access rules are enforced with Row Level Security in the database:
- `anon`: read-only access to public directory and info tables.
- `patient`: their own rows only (current behaviour).
- `provider_staff`: rows linked to their provider, and only where the patient has given consent.
- `admin`: data imports, moderation and verification.

### 5.4 Server-side logic (server functions and scheduled jobs)

**Rule:** the app reads through Row Level Security, as the signed-in user, and changes only simple personal data directly (their own prescriptions, dose logs, saved places). Anything involving another party goes through a server function (a Postgres function called with `rpc`). Each one, in one transaction: checks permission, checks the step is valid, changes the data, writes the audit log, creates the notifications. The foundation is in migration `002` (`private` schema, `audit_log`, `private.log_audit`); the template is in `server/supabase/README.md`.

Built:

- `search_providers`: distance plus every filter, with paged results; `get_provider` for the provider page.
- Partner pilot: `submit_partner_claim` and `review_partner_claim`; `portal_*` functions for the listing, hours, services, slots, bookings, requests and orders; `book_slot` and `cancel_appointment` for patients.
- Renewals and orders: `request_prescription_confirmation`, `request_renewal`, `place_medication_order`, `cancel_medication_order`, `set_renewal_alerts`, `revoke_consents`.
- Scheduled jobs: `private.run_dose_reminders` (every 15 minutes) and `private.run_supply_alerts` (daily; also sends renewal requests to clinics when the patient allowed it).
- `private.notify`: one place that creates notifications. In-app only for now.
- Assistant (app server): emergency rules → identifiers removed → Claude chooses from the catalogue → links into the Care Finder.

Still to build:

- `geocode`: typed addresses to coordinates, with caching.
- `import_providers`: scheduled import from the official sources; updates existing rows using the source ID and sets `last_verified_at`.
- Email, web push or SMS delivery on top of `notifications`.

### 5.5 Built differently from the plan

| Plan | Built | Why |
|---|---|---|
| PostGIS for distance | Latitude and longitude columns, distance computed in SQL with a bounding-box prefilter | Fast enough for one island's few thousand listings, and testable without extensions. Switch to PostGIS if the directory grows province-wide. |
| pgvector matching for the assistant | Claude chooses from the catalogue of kinds of care, with a fixed answer format; keyword matching as fallback | About 25 kinds of care fit in one prompt, so embeddings add nothing yet. The answer can only name catalogue entries. |
| Assistant in a Supabase Edge Function | On the app server | The app server already holds secrets and runs every request; one less service to deploy. |
| React Query in the browser | Route loaders and actions on the server | Pages arrive with their data, work without JavaScript, and the browser never talks to Supabase. |
| react-i18next | Small typed message files | Missing translations fail the type check; no extra library. |
| Tailwind + CSS Modules | Tailwind only | One way to style. |
| Email, push and SMS reminders | In-app notifications | No outside messaging service (and no personal data sent to one) until the privacy assessment covers it. |
| `practitioners` table, doctors' RAMQ status | Not built; coverage is stored per service | Needs the official sources and their licences (§4.1, §8). |
| `partner_verifications` with documents in Storage | `partner_claims`: professional order, permit number and contact details, reviewed by an admin | Enough for a pilot with a few partners, checked by hand against the professional registers. |

---

## 6. Data model (additions to the current schema)

Built in migrations `003` to `013` as described here, except where §5.5 says otherwise: no PostGIS `location` column or embeddings, no `practitioners` yet, and `partner_claims` instead of `partner_verifications`.

Existing: `profiles`, `medications`, `prescriptions`, `dose_logs`, and `audit_log` (who did what, to which record, and when; new entries only, never edited or deleted — added in migration 002).

**Directory (public read)**
- `providers` — id, type (`clinic | gmf | clsc | hospital | lab | imaging | pharmacy | urgent_care`), name, address, postal code, `region_code` (Quebec administrative region), `location geography(Point)`, phone, email, website, external booking URL (RVSQ, Clic Santé or the clinic's own), `network` (`public | private`), wheelchair access, languages, `source`, `source_id`, `last_verified_at`, `is_partner`.
- `provider_services` — provider, specialty/service, `coverage` (`ramq | public_network | private_insured | private_paid`), waiting-time note (optional, partner-supplied).
- `specialties` — code, name in French and English, synonyms in both languages (used for search), description embedding (`vector`).
- `practitioners` — professional order, permit number, name, specialty, `ramq_status` (`participating | non_participating | opted_out`, doctors only); `practitioner_locations` links practitioners to providers (many-to-many).
- `opening_hours` — provider, day of week, opens, closes.
- `listing_reports` — "report a mistake" submissions.

**Information hub (public read)**
- `medications` — extended with official database ID, source, `reviewed_at`.
- `medications` also gets the Health Canada drug identification number (DIN) and whether the RAMQ public plan covers it.
- `health_topics` — slug, `locale` (`fr | en`), title, body, sources, `reviewed_at`, linked specialties.

**Partners**
- `provider_members` — user, provider, role (`owner | staff | pharmacist`), `verified_at`.
- `partner_verifications` — submitted documents, status, reviewer.

**Patient & care (restricted by Row Level Security)**
- `prescriptions` — add `source` (`self_entered | partner_confirmed`), `prescriber_provider_id`, `quantity`, `supply_end_date`, `confirmed_by`, `confirmed_at`.
- `consents` — patient, provider, scope (`renewal_alerts | prescriptions | appointments`), `granted_at`, `revoked_at`.
- `appointment_slots`, `appointments` — provider, start/end, status.
- `renewal_requests` — prescription, provider, status (`pending | renewed | appointment_needed | declined`).
- `medication_orders` — prescription, pharmacy, `fulfilment` (`pickup | delivery`), status, delivery address (stored only while needed).
- `saved_providers`.

---

## 7. Roadmap

Each phase delivers something useful on its own. ✅ means built and tested with fictional data. The "done when" goals that involve real people (real bookings, a real renewal) can only be met in the pilot.

### Phase 0 — Make the app public-first ✅
- Server rendering (React Router framework mode) with cookie-based Supabase auth, and the server-logic foundation (migration `002`).
- `/` is the search-first home page; visitors are never sent straight to sign-in.
- The dashboard moved to `/me` (`/dashboard` redirects there).
- Fixed: the sign-in page redirecting while rendering; "today" calculated in UTC (now Montréal time); cached data not tied to the signed-in user; "skipped" doses labelled "Missed"; the half-done Tailwind 4 change.
- French and English, French by default.
- **Still to do:** move the Supabase project to the Canada (Central) region before any real patient data exists.
- **Done when:** a visitor reaches useful content without seeing a login screen. ✅

### Phase 1 — Care Finder MVP ✅ (fictional data)
- Tables for providers, services with their coverage, kinds of care, opening hours, boroughs and postal areas.
- Search with distance, kind of care, type, public/private, coverage, language, wheelchair access, open now, accepting new patients and online booking; list and map; provider pages with contact details, external booking links and the official Quebec services.
- "Report a mistake" and the admin review queue.
- About 300 fictional listings across the island (`synthetic_directory.sql`, generated).
- **Still to do:** import public network facilities from Données Québec; add the real private physio, imaging and lab clinics in the first boroughs; doctors' RAMQ status; geocoding typed addresses.
- **Done when:** anyone in the first Montréal boroughs can find the nearest physiotherapist (or GP, imaging centre, etc.) and get their contact details in under a minute. ✅ with fictional data.

### Phase 2 — Information Hub ✅ (demo content)
- Topic and medication pages in French and English, with sources and review dates, and the "which professional do I need?" guide.
- 12 demo topics, each linked to a matching search (a test checks every topic has one).
- **Still to do:** medication pages from Health Canada's Drug Product Database and the RAMQ list; 30–50 topics written or reviewed by health professionals.
- **Done when:** every topic page links to a matching search. ✅

### Phase 3 — My Health accounts ✅
- Prescriptions with dose times and supply end date, today's doses, adherence summary.
- Missed-dose reminders and running-low warnings (`pg_cron`, in-app notifications).
- Saved places; privacy page with consents, data export and account deletion.
- **Done when:** a patient gets a reminder for a missed dose and can export or delete their data. ✅

### Phase 4 — Partner pilot ✅ (ready for a pilot)
- Claim a listing, admin approval, then the partner portal: listing, hours, services, time slots, bookings.
- Patients book and cancel; clinics confirm, decline, cancel or complete. Every step is in the audit log and notifies the other side.
- **Still to do:** inviting staff (the `staff` role exists, but there's no screen to add staff yet); rescheduling (for now, cancel and book again); syncing slots from clinics' booking software; recruiting 3–5 pilot clinics.
- **Done when:** real bookings are made through the app at partner clinics. Needs the pilot.

### Phase 5 — Renewals, then pharmacy orders ✅ (ready for a pilot)
- `partner_confirmed` prescriptions: the patient asks a partner clinic, which confirms or declines. Editing the medication, dose or schedule removes the confirmation, and so does deleting the confirming clinic's listing (migration `009`).
- Consent recorded whenever the patient sends a clinic or pharmacy a request, and withdrawable from the privacy page.
- Running-low alerts to the patient and, if allowed, an automatic renewal request to the clinic; the clinic renews, asks for an appointment, or declines.
- Orders from partner pharmacies: pickup, or delivery when the pharmacy offers it. The pharmacy accepts or rejects the order, marks it ready for pickup or out for delivery, then completed. The patient can cancel until the pharmacy marks it ready or sends it out.
- **Still to do:** confirm the pharmacy rules with the Ordre des pharmaciens (§4.4), and offer delivery only where allowed; recruit partner pharmacies.
- **Done when:** a patient's renewal and pickup are completed fully through the app at partner clinics and pharmacies. Needs the pilot.

### Phase 6 — Search Assistant ✅
- Emergency check with fixed rules before any AI (911, 988, the Poison Centre, 811), tested with French and English phrases.
- Identifiers removed from the text; Claude chooses up to three kinds of care from the catalogue, in a fixed answer format; if Claude declines, the API retries on another model; if it fails, keyword matching takes over.
- Results link into the Care Finder, keeping the postal code. Rate-limited.
- **Still to do:** a test set of everyday descriptions (French and English) with the expected kinds of care, reviewed by a clinician, to measure the "done when" goal; a clinician's review of the emergency phrases.
- **Done when:** the assistant turns everyday descriptions into correct searches, and the emergency check passes a set of test cases. The emergency check passes its tests; accuracy needs the test set above.

---

## 8. Open decisions

1. ~~Launch region~~ → **Montréal (06)**. Still to decide: which boroughs to fill with private clinics first.
2. Licences and reuse terms for each data source in §4.1, especially the professional orders' directories.
3. Law 25 legal review: privacy impact assessment, privacy policy, person in charge of privacy.
4. Notification channels beyond in-app notifications (email, web push, SMS), and which provider sends them.
5. ~~AI provider and model~~ → **Claude** (`claude-opus-5-5` by default, set with `ASSISTANT_MODEL`). It receives only the description, with identifiers removed. Still to decide:
   - whether sending even de-identified health descriptions outside Quebec is acceptable (part of the privacy impact assessment);
   - whether a cheaper model is accurate enough, once the assistant has a test set (§7, Phase 6).
6. Partner business model: free pilot, subscription, or per-booking fee. Search ranking must never be paid.
7. Who reviews the health content and the emergency rules before launch, and how often (a clinician, a pharmacist, a partner organisation).

## 9. Out of scope (for now)

- Public patient reviews and star ratings.
- Diagnosis or treatment advice from AI.
- Health-y handling delivery itself or holding medication stock.
- Payments between patients and clinics.
- Native mobile apps (the web app should be mobile-first; a phone-installable web app can come later).

## 10. Go-live checklist

Everything here is needed before real patients use the app. The legal items need a lawyer (§4.4).

**Data**
- [ ] Remove the demo data (README → "Removing the demo data") and replace the demo topics and medications.
- [ ] Import the public network facilities from Données Québec, after checking the licence (§4.1).
- [ ] Add the real private physio, imaging and lab clinics in the first boroughs, each with its source and `last_verified_at`.
- [ ] Medication pages from Health Canada's Drug Product Database and the RAMQ list.
- [ ] Every topic page written or reviewed by a health professional, with real sources and review dates.
- [ ] Check every official link and phone number in `client/src/features/directory/official.ts` and the emergency box (911, 988, 811, Info-Social, the Poison Centre, Rendez-vous santé Québec, Clic Santé).

**Legal and privacy**
- [ ] Law 25: person in charge of privacy named and published, privacy policy, consent wording reviewed.
- [ ] Privacy impact assessment covering the hosting, the AI service, the map tiles and any email or SMS provider.
- [ ] Health Canada: confirm the assistant isn't a medical device (it routes to a kind of care; it doesn't diagnose).
- [ ] Pharmacy rules confirmed with the Ordre des pharmaciens; listing rules with the professional orders.
- [ ] Terms of use, and a French-language review of the interface and content.

**Hosting and security**
- [ ] Supabase project in Canada (Central), and the app server hosted in Canada: the deploy pipeline targets Cloud Run in Montréal; do its one-time setup ([docs/deployment.md](docs/deployment.md)).
- [ ] `SUPABASE_SERVICE_ROLE_KEY` and `ANTHROPIC_API_KEY` stored as secrets on the host, never in the repository.
- [ ] Rate limits are kept in each server's memory: with more than one server, move them to a shared store or the database.
- [ ] Map tiles from a tile provider: the public OpenStreetMap servers don't allow production traffic. The tile URL is in `ResultsMap.tsx`.
- [ ] Supabase Auth: French and English email templates (sign-up confirmation and password reset), a production email (SMTP) provider, the production redirect URL, bot protection on sign-up.
- [ ] Backups and point-in-time recovery turned on; a short list of who can open the production database.

**Checks**
- [ ] The two `pg_cron` jobs exist and run (Supabase dashboard → Cron).
- [ ] Database tests and smoke tests pass against a staging project with the real migrations.
- [ ] The main flows tested on real phones and browsers, including with a screen reader.
- [ ] Assistant: test set built and reviewed by a clinician, emergency phrases reviewed, model and cost decided (§8).
- [ ] Each partner checked against its professional register before its claim is approved, with a signed pilot agreement.
