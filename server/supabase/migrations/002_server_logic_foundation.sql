-- 002: Foundation for keeping business rules on the server.
--
-- Rule (see server/supabase/README.md):
--   * The browser may read through Row Level Security and edit simple personal data
--     (its own prescriptions and dose logs).
--   * Anything involving another party (bookings, renewals, orders, consents, partner
--     verification) goes through server functions that check permissions, validate the
--     step, write the audit log and send notifications, in one transaction.
--
-- This migration adds the shared pieces those functions need (private schema, audit log)
-- and closes two gaps in 001 where the database trusted the browser too much.

-- ---------------------------------------------------------------------------
-- 1. Private schema for internal helpers
-- ---------------------------------------------------------------------------
-- Supabase's API only exposes the schemas listed in its API settings (`public` by
-- default), so functions in `private` can't be called from the browser.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Audit log: append-only record of sensitive actions
-- ---------------------------------------------------------------------------
-- Store ids, not personal details, in `details`.
-- No foreign keys on purpose: entries must survive the rows they describe.
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamp with time zone not null default now(),
  actor_id uuid,                    -- who did it (auth.uid()); null for system jobs
  subject_user_id uuid,             -- the patient the entry is about, if any
  action text not null,             -- e.g. 'booking.confirmed', 'renewal.requested'
  entity_table text not null,       -- e.g. 'appointments'
  entity_id uuid,
  details jsonb not null default '{}'::jsonb
);

create index if not exists audit_log_subject_idx on public.audit_log (subject_user_id, occurred_at desc);
create index if not exists audit_log_entity_idx on public.audit_log (entity_table, entity_id);

alter table public.audit_log enable row level security;

-- Patients can see what happened to their own data (who accessed or changed it).
drop policy if exists "Users can view audit entries about themselves" on public.audit_log;
create policy "Users can view audit entries about themselves"
  on public.audit_log for select
  to authenticated
  using ((select auth.uid()) = subject_user_id);

-- Nobody writes to it directly from the API: entries come from server functions only.
revoke insert, update, delete, truncate on public.audit_log from anon, authenticated;

-- Append-only, even for the service role (which bypasses Row Level Security).
create or replace function private.reject_audit_log_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only: % is not allowed', tg_op;
end;
$$;

drop trigger if exists audit_log_no_update_or_delete on public.audit_log;
create trigger audit_log_no_update_or_delete
  before update or delete on public.audit_log
  for each row execute function private.reject_audit_log_change();

drop trigger if exists audit_log_no_truncate on public.audit_log;
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function private.reject_audit_log_change();

-- Helper for server functions. Callable only from functions owned by the database owner
-- (security definer), never from the API.
create or replace function private.log_audit(
  p_action text,
  p_entity_table text,
  p_entity_id uuid default null,
  p_subject_user_id uuid default null,
  p_details jsonb default '{}'::jsonb
)
returns void
language sql
set search_path = ''
as $$
  insert into public.audit_log (actor_id, subject_user_id, action, entity_table, entity_id, details)
  values (auth.uid(), p_subject_user_id, p_action, p_entity_table, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

revoke all on function private.log_audit(text, text, uuid, uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Profiles: users may only change their display name
-- ---------------------------------------------------------------------------
-- 001 let a signed-in user update any column of their own profile, including `email`.
-- Because `email` is unique, setting it to someone else's address made that person's
-- sign-up fail. `email` is now only written by the sign-up trigger, and profile rows
-- are only created by that trigger.
revoke insert, update on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;

drop policy if exists "Users can insert their own profile" on public.profiles;

-- Security definer functions must pin search_path so they can't be tricked into
-- running someone else's objects.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, updated_at)
  values (new.id, new.email, timezone('utc'::text, now()))
  on conflict (id) do update
    set email = excluded.email,
        updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Dose logs must point at one of the user's own prescriptions
-- ---------------------------------------------------------------------------
-- 001 only checked `user_id`, and foreign-key checks ignore Row Level Security, so a
-- user could attach dose logs to another user's prescription.
drop policy if exists "Users can insert their own dose logs" on public.dose_logs;
create policy "Users can insert their own dose logs"
  on public.dose_logs for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.prescriptions p
      where p.id = prescription_id and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can update their own dose logs" on public.dose_logs;
create policy "Users can update their own dose logs"
  on public.dose_logs for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.prescriptions p
      where p.id = prescription_id and p.user_id = (select auth.uid())
    )
  );
