# Database and server logic

Migrations live in `migrations/` and run in order (`001_…`, `002_…`). Seeds live in `seeds/`.

## Where business rules live

| What | Where | How the browser reaches it |
|---|---|---|
| Reading data | Postgres, protected by Row Level Security (RLS) | `supabase.from('table').select()` |
| Simple personal data: your own prescriptions, dose logs, saved clinics | Postgres + RLS | Direct `insert` / `update` / `delete` |
| Anything involving another party: bookings, renewals, orders, consents, partner verification | **Server functions only** | `supabase.rpc('function_name', args)` |

Two kinds of server function:

- **Postgres function (`rpc`)** for anything that only touches the database. This is the default choice.
- **Supabase Edge Function** when the step needs an outside service or a secret (email/SMS, AI, address lookups). It should still do its database work by calling a Postgres function, so the same checks apply.

Every server function does all of this **in one transaction**:

1. Checks the caller is allowed (`auth.uid()`, their role, the patient's consent).
2. Checks the step is valid from the current status (an order can't jump from `pending` to `delivered`).
3. Changes the data.
4. Writes to `audit_log` with `private.log_audit(...)`.
5. Queues the notification, if any.

Either everything is saved or nothing is.

For tables with a workflow, revoke direct writes so the function is the only way in:

```sql
revoke insert, update, delete on public.appointments from anon, authenticated;
```

### Template

```sql
create or replace function public.confirm_appointment(p_appointment_id uuid)
returns public.appointments
language plpgsql
security definer       -- runs with the owner's rights, so direct writes can stay revoked
set search_path = ''   -- always; qualify every name (public.appointments, auth.uid())
as $$
declare
  v_appointment public.appointments;
begin
  -- 1. Allowed?
  select * into v_appointment
  from public.appointments
  where id = p_appointment_id
  for update;  -- lock the row so two clicks can't both succeed

  if not found or not private.is_provider_staff(v_appointment.provider_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  -- 2. Valid step?
  if v_appointment.status <> 'requested' then
    raise exception 'appointment is %, it cannot be confirmed', v_appointment.status;
  end if;

  -- 3. Change the data.
  update public.appointments
  set status = 'confirmed', updated_at = now()
  where id = p_appointment_id
  returning * into v_appointment;

  -- 4. Audit log (same transaction).
  perform private.log_audit(
    'appointment.confirmed', 'appointments', v_appointment.id, v_appointment.patient_id
  );

  -- 5. Notification: e.g. insert a row that an Edge Function sends.

  return v_appointment;
end;
$$;

-- Supabase grants EXECUTE on new public functions to everyone; narrow it.
revoke execute on function public.confirm_appointment(uuid) from public, anon;
grant execute on function public.confirm_appointment(uuid) to authenticated;
```

(`appointments` and `private.is_provider_staff` don't exist yet; they arrive with bookings in Phase 4.)

From the app, call it from a server action with `context.get(supabaseContext).rpc('confirm_appointment', { p_appointment_id: id })`, or from the browser with `getSupabaseBrowserClient().rpc(...)`. Both act as the signed-in user, so the function's checks apply.

## Rules for every migration

- Enable RLS on every new table, and write policies for each operation the API needs.
- `security definer` functions must `set search_path = ''`.
- Internal helpers go in the `private` schema. Keep `private` out of Supabase → Settings → API → Exposed schemas.
- Prefer idempotent SQL (`create … if not exists`, `create or replace`, `drop policy if exists` before `create policy`).
- `audit_log` is append-only (a trigger rejects updates, deletes and truncates). Store ids in `details`, not personal information.

## Applying migrations

With the Supabase CLI: `supabase db push`.
Without it: run each file in `migrations/` in order in the Supabase SQL editor, then `seeds/seed.sql` for development data.
