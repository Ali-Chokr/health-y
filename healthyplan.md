# Health-y — Product & Architecture Plan (v2)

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
- **Privacy:** don't send account information to the AI service. Strip anything that identifies the person, and don't keep visitors' requests.
- **Matching:** pgvector compares the request with stored descriptions of each specialty and service.
- **Runs in a Supabase Edge Function** so the AI service's API key never reaches the browser.
- **Rate-limited** for visitors.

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

### 5.1 Stack

- **Frontend:** React + TypeScript, React Router in framework mode on Vite (pages rendered on the server, then interactive in the browser), React Query for fetching and caching data, Tailwind + CSS Modules for styling, react-i18next for French/English (French by default).
- **Hosting region:** Supabase Canada (Central), with patient data kept in Canada (§4.4). The app server (Node) also needs a host with a Canadian region, because it handles sign-in cookies.
- **Maps:** Leaflet with OpenStreetMap tiles (or a provider with a free plan). Turning typed addresses into coordinates uses an external service, called from an Edge Function, with caching and rate limits.
- **Backend:** Supabase.
  - Postgres with **PostGIS** for distance searches.
  - **pgvector** for the search assistant.
  - Auth.
  - Row Level Security.
  - Storage for partner verification documents.
  - Edge Functions.
  - `pg_cron` for scheduled jobs.
- **CI/CD:** GitHub Actions: lint, type check, tests and build on every pull request, plus database migration checks.

### 5.2 Frontend routes

| Route | Access | Purpose |
|---|---|---|
| `/` | public | Search-first home page (Care Finder entry + assistant) |
| `/find` | public | Results list + map with filters (filters stored in the URL so searches can be shared) |
| `/providers/:id` | public | Provider details, contact, book (if partner) |
| `/info`, `/info/medications/:slug`, `/info/topics/:slug` | public | Information hub |
| `/auth` | public | Sign in / sign up (opened only when needed, then returns the user to where they were) |
| `/me` | patient | My Health dashboard (prescriptions, reminders, adherence) |
| `/me/appointments`, `/me/orders`, `/me/privacy` | patient | Bookings, renewals/orders, consents & data export |
| `/portal/*` | partner staff | Clinic / pharmacy portal |
| `/admin/*` | admin | Data imports, mistake reports, partner verification |

Protected pages are nested under a guard layout route (`client/src/routes/require-auth.tsx`; a role-checking one comes with the portal). Its server loader redirects visitors before anything renders, instead of each page redirecting itself.

### 5.3 Roles

Roles are stored in the database (`user_roles`, `provider_members`), never read from data the browser sends. Access rules are enforced with Row Level Security in the database:
- `anon`: read-only access to public directory and info tables.
- `patient`: their own rows only (current behaviour).
- `provider_staff`: rows linked to their provider, and only where the patient has given consent.
- `admin`: data imports, moderation and verification.

### 5.4 Server-side logic (Edge Functions / scheduled jobs)

**Rule:** the browser reads through Row Level Security and edits only simple personal data (its own prescriptions, dose logs, saved clinics). Anything involving another party goes through a server function (Postgres function or Edge Function). Each one, in one transaction: checks permission, checks the step is valid, changes the data, writes the audit log, queues the notification. The foundation is in migration `002` (`private` schema, `audit_log`, `private.log_audit`); the template is in `server/supabase/README.md`.

- `search_providers`: a database function using PostGIS for distance plus the filters, with paged results.
- `geocode`: turns addresses into coordinates, with caching.
- `assistant`: emergency check → AI call → pgvector match → filters for the Care Finder.
- `import_providers`: scheduled import from the launch region's official source; updates existing rows using the source ID and sets `last_verified_at`.
- `cron_missed_doses`, `cron_running_low`: reminders to patients and, with consent, renewal alerts to clinics.
- `notify`: one place that sends email, web push and later SMS.

---

## 6. Data model (additions to the current schema)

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

Each phase delivers something useful on its own.

### Phase 0 — Make the app public-first (small)
- ✅ Server rendering (React Router framework mode) with cookie-based Supabase auth, and the server-logic foundation (migration `002`).
- `/` becomes the search-first home page; stop sending visitors straight to sign-in.
- Move the dashboard to `/me` (the account guard already exists).
- Fix existing issues:
  - ✅ the sign-in page redirected while it was still rendering (now a server redirect);
  - "today" is calculated in UTC instead of local time;
  - ✅ cached data wasn't tied to the signed-in user (now cleared on sign-out or account switch);
  - a "skipped" dose is labelled "Missed".
- Finish or undo the half-done Tailwind v4 change: most utility classes (`rounded-md`, `px-4`, …) are missing from the built CSS.
- Add French/English translations (French default) and move the Supabase project to the Canada (Central) region before any real patient data exists.
- **Done when:** a visitor reaches useful content without seeing a login screen.

### Phase 1 — Care Finder MVP (launch city)
- PostGIS, the `providers` / `provider_services` / `specialties` / `opening_hours` tables.
- Import public network facilities for the whole island of Montréal from Données Québec, plus doctors' RAMQ status.
- Add private physio, imaging and lab clinics in the first boroughs by hand.
- Search page with distance, specialty, public/private and open-now filters; list + map; provider pages with contact details and external booking links.
- "Report a mistake" + admin review queue.
- **Done when:** anyone in the first Montréal boroughs can find the nearest physiotherapist (or GP, imaging centre, etc.) and get their contact details in under a minute.

### Phase 2 — Information Hub
- Medication pages from the official database; first 30–50 topic pages and "which professional do I need?" guides linked to the Care Finder.
- **Done when:** every topic page links to a matching search.

### Phase 3 — My Health accounts
- Prescription tracking (current MVP, cleaned up), dose reminders with `pg_cron` + notifications, adherence summary, saved providers, privacy page (consents, export, delete).
- **Done when:** a patient gets a reminder for a missed dose and can export or delete their data.

### Phase 4 — Partner pilot (3–5 clinics)
- Partner portal: claim a listing, get verified, add staff.
- Partner clinics manage their listing and time slots; patients book appointments.
- Audit log in place.
- **Done when:** real bookings are made through the app at partner clinics.

### Phase 5 — Renewals, then pharmacy orders
- `partner_confirmed` prescriptions, consents, "running low" alerts to clinics, renewal workflow.
- Partner pharmacy pilot: pickup first, delivery later and only where allowed.
- **Done when:** a patient's renewal and pickup are completed fully through the app at partner clinics and pharmacies.

### Phase 6 — Search Assistant
- Specialty description embeddings, emergency check, assistant Edge Function, Care Finder handoff.
- **Done when:** the assistant turns everyday descriptions into correct searches, and the emergency check passes a set of test cases.

---

## 8. Open decisions

1. ~~Launch region~~ → **Montréal (06)**. Still to decide: which boroughs to fill with private clinics first.
2. Licences and reuse terms for each data source in §4.1, especially the professional orders' directories.
3. Law 25 legal review: privacy impact assessment, privacy policy, person in charge of privacy.
4. Notification channels for the first version (email + web push, SMS later?).
5. AI provider and model for the assistant. Prefer one that can keep data in Canada, or send it nothing that identifies the user.
6. Partner business model: free pilot, subscription, or per-booking fee. Search ranking must never be paid.

## 9. Out of scope (for now)

- Public patient reviews and star ratings.
- Diagnosis or treatment advice from AI.
- Health-y handling delivery itself or holding medication stock.
- Payments between patients and clinics.
- Native mobile apps (the web app should be mobile-first; a phone-installable web app can come later).
