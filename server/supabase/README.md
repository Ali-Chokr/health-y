# Database and server logic

Migrations live in `migrations/` and run in filename order (`001_…` to `013_…`). Seeds live in `seeds/`. The [main README](../../README.md#database) lists what each migration adds and the order to load the seeds.

## Where business rules live

| What | Where | How the app reaches it |
|---|---|---|
| Reading data | Postgres, protected by Row Level Security (RLS) | `supabase.from('table').select()` in a route `loader` |
| Simple personal data: your own prescriptions, dose logs, saved places | Postgres + RLS (and column grants on `prescriptions`) | Direct `insert` / `update` / `delete` in a route `action` |
| Anything involving another party: bookings, listing claims, confirmations, renewals, orders, consents | **Server functions only** | `supabase.rpc('function_name', args)` in a route `action` |

The app always calls Supabase from the server (loaders and actions), as the signed-in user, so RLS and the functions' checks apply. The browser never talks to Supabase directly.

A server function is a Postgres function called with `rpc`. If a step ever needs an outside service or a secret (email, SMS, address lookups), do that part in the app server or an Edge Function, and still do the database work through a Postgres function so the same checks apply.

Every server function does all of this **in one transaction**:

1. Checks the caller is allowed (`auth.uid()`, `private.has_role('admin')`, `private.is_member(provider_id)`, the patient's consent).
2. Checks the step is valid from the current status (an order can't jump from `pending` to `completed`).
3. Changes the data.
4. Writes to `audit_log` with `private.log_audit(...)`.
5. Creates the notifications with `private.notify(...)` (one user) or `private.notify_members(...)` (a clinic's staff).

Either everything is saved or nothing is.

For tables with a workflow, revoke direct writes so the function is the only way in:

```sql
revoke insert, update, delete, truncate on public.appointments from anon, authenticated;
```

### Template

This is how `007_partners_booking.sql` lets a clinic answer a booking (shortened; the real one also frees the slot and puts the clinic's name and the time in the notification):

```sql
create or replace function public.portal_respond_appointment(p_appointment_id uuid, p_action text, p_note text default null)
returns void
language plpgsql
security definer       -- runs with the owner's rights, so direct writes can stay revoked
set search_path = ''   -- always; qualify every name (public.appointments, auth.uid())
as $$
declare
  v_appointment public.appointments;
  v_next text;
begin
  -- 1. Allowed? Lock the row so two clicks can't both succeed.
  select * into v_appointment from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'appointment not found' using errcode = 'P0002';
  end if;
  perform private.require_member(v_appointment.provider_id);  -- raises 42501 for anyone else

  -- 2. Valid step? List every allowed transition; anything else is refused.
  v_next := case
    when v_appointment.status = 'requested' and p_action = 'confirm' then 'confirmed'
    when v_appointment.status = 'requested' and p_action = 'decline' then 'declined'
    when v_appointment.status = 'confirmed' and p_action = 'cancel' then 'cancelled_by_provider'
    when v_appointment.status = 'confirmed' and p_action = 'complete' then 'completed'
  end;
  if v_next is null then
    raise exception 'cannot % an appointment that is %', p_action, v_appointment.status using errcode = 'P0001';
  end if;

  -- 3. Change the data.
  update public.appointments set status = v_next, provider_note = nullif(btrim(p_note), ''), updated_at = now()
  where id = p_appointment_id;

  -- 4. Audit log (same transaction). Ids only, never personal information.
  perform private.log_audit('appointment.' || v_next, 'appointments', p_appointment_id, v_appointment.patient_id);

  -- 5. Tell the patient.
  if v_next in ('confirmed', 'declined') then
    perform private.notify(v_appointment.patient_id, 'appointment_' || v_next, jsonb_build_object('appointment_id', p_appointment_id));
  end if;
end;
$$;

-- Supabase grants EXECUTE on new public functions to everyone; narrow it.
revoke execute on function public.portal_respond_appointment(uuid, text, text) from public, anon;
grant execute on function public.portal_respond_appointment(uuid, text, text) to authenticated;
```

From the app, call it in an action: `context.get(supabaseContext).rpc('portal_respond_appointment', { p_appointment_id: id, p_action: 'confirm' })`. Raise `42501` for "not allowed", `P0001` for an invalid step and `P0002` for "not found". The feature's `*.server.ts` turns the usual refusals into named errors for the page, mostly by matching the exception message (see `bookSlot` in `client/src/features/booking/booking.server.ts`), so keep those messages short and don't reword them casually.

## Rules for every migration

- Enable RLS on every new table, and write a policy for each operation the API needs. Revoke what visitors (`anon`) shouldn't read, even when the policies would return nothing.
- `security definer` functions must `set search_path = ''`.
- Internal helpers go in the `private` schema. Keep `private` out of Supabase → Settings → API → Exposed schemas.
- **End every migration with** `revoke execute on all functions in schema private from public;`. Postgres lets everyone run new functions by default, and `alter default privileges` doesn't stop it for functions created by other roles. Grant a private helper to `anon` or `authenticated` only when RLS policies need it, and add it to `CALLABLE_BY_API_ROLES` in `tests/foundation.test.ts`; that test fails for any other private function the API can call.
- Prefer idempotent SQL (`create … if not exists`, `create or replace`, `drop policy if exists` before `create policy`).
- Don't edit a migration that may already be applied somewhere: add a new one.
- `audit_log` is append-only (a trigger rejects updates, deletes and truncates). Store ids in `details`, not personal information.
- Store times as `timestamp with time zone`. When a rule depends on the local day or hour (reminders, "today's doses", "open now"), convert with `at time zone 'America/Montreal'`.
- Add tests in `../tests/` for every new table and function: who can read it, who can change it, and every status transition.

## Scheduled jobs

Migration 006 schedules two `pg_cron` jobs, if the extension is available:

| Job | When | Runs |
|---|---|---|
| `health-y-dose-reminders` | every 15 minutes | `private.run_dose_reminders()`: one reminder for each dose not logged 1 to 3 hours after its time (Montréal time). |
| `health-y-supply-alerts` | daily at 13:00 UTC | `private.run_supply_alerts()`: warns patients whose supply ends within 7 days and, for confirmed prescriptions whose patient allowed it (migration 008), sends a renewal request to the prescribing clinic: once per low-supply period, and not again after the patient cancelled it or the clinic declined it (migration 013). |

Both are safe to run again: notifications have a dedupe key, and a prescription can have only one pending renewal request.

## Applying migrations

In the Supabase SQL editor, run each file in `migrations/` that isn't applied yet, in order. Then the seeds, in the order given in the main README. With the Supabase CLI, run `supabase init` once, keep these files in its `supabase/migrations` folder, then `supabase link` and `supabase db push`.

## Tests

`npm test` in `server/` creates a fresh Postgres (PGlite, running inside Node), adds the parts of Supabase the migrations rely on (`tests/support/supabase-bootstrap.sql`: the `anon` and `authenticated` roles, `auth.users`, `auth.uid()`), applies every migration and the seeds, and runs the tests. `db.as(userId, fn)` runs queries as that signed-in user, or as a visitor with `null`, so RLS applies just as it does through the API.

The demo and the end-to-end checks (`npm run demo` and `npm run test:e2e` in `client/`) run on `local/stand-in.mjs`. It's a local stand-in for Supabase that loads every migration in `migrations/` on start, so a new migration needs no extra step there. It copies only the parts of Supabase Auth and the Data API that the app uses. If the app starts using another one (a new filter, an auth endpoint), add it to the stand-in.
