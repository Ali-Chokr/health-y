-- 006: My Health — dose schedules, reminders, adherence, notifications, saved clinics, data export.
-- All times are scheduled in Montréal time.

-- ---------------------------------------------------------------------------
-- 1. Prescriptions get a schedule; medications don't have to come from the list
-- ---------------------------------------------------------------------------
alter table public.prescriptions
  add column if not exists dose_times time[] not null default '{08:00}',
  add column if not exists supply_end_date date;

alter table public.prescriptions alter column medication_id drop not null;

alter table public.prescriptions drop constraint if exists prescriptions_dose_times_check;
alter table public.prescriptions add constraint prescriptions_dose_times_check
  check (cardinality(dose_times) between 1 and 12);

-- Existing rows: spread their daily doses over the day.
update public.prescriptions
set dose_times = case frequency_per_day
  when 2 then '{08:00,20:00}'::time[]
  when 3 then '{08:00,14:00,20:00}'::time[]
  when 4 then '{08:00,12:00,16:00,20:00}'::time[]
  else '{08:00}'::time[]
end
where dose_times = '{08:00}'::time[] and frequency_per_day > 1;

-- One log per scheduled dose.
alter table public.dose_logs add column if not exists scheduled_for timestamp with time zone;
create unique index if not exists dose_logs_slot_key
  on public.dose_logs (prescription_id, scheduled_for) where scheduled_for is not null;

-- ---------------------------------------------------------------------------
-- 2. Notifications (in-app inbox; email/SMS can read the same rows later)
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- dose_missed, supply_low, appointment_*, renewal_*, order_*, … (see the app's message files)
  kind text not null,
  data jsonb not null default '{}'::jsonb,
  -- Stops a job from sending the same notification twice.
  dedupe_key text,
  read_at timestamp with time zone,
  created_at timestamp with time zone not null default now(),
  unique (user_id, dedupe_key)
);

create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
revoke insert, update, delete, truncate on public.notifications from anon, authenticated;
revoke select on public.notifications from anon;
grant update (read_at) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;

drop policy if exists "Users can read their notifications" on public.notifications;
create policy "Users can read their notifications" on public.notifications
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users can mark their notifications read" on public.notifications;
create policy "Users can mark their notifications read" on public.notifications
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete their notifications" on public.notifications;
create policy "Users can delete their notifications" on public.notifications
  for delete to authenticated using ((select auth.uid()) = user_id);

-- For server functions (bookings, renewals, orders, jobs). Not callable from the API.
create or replace function private.notify(p_user_id uuid, p_kind text, p_data jsonb default '{}'::jsonb, p_dedupe_key text default null)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, data, dedupe_key)
  values (p_user_id, p_kind, coalesce(p_data, '{}'::jsonb), p_dedupe_key)
  on conflict (user_id, dedupe_key) do nothing;
$$;

create or replace function public.mark_notifications_read()
returns integer
language sql
set search_path = ''
as $$
  with updated as (
    update public.notifications set read_at = now()
    where user_id = auth.uid() and read_at is null
    returning 1
  )
  select count(*)::int from updated;
$$;

revoke execute on function public.mark_notifications_read() from public, anon;
grant execute on function public.mark_notifications_read() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Saved clinics
-- ---------------------------------------------------------------------------
create table if not exists public.saved_providers (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_id uuid not null references public.providers(id) on delete cascade,
  created_at timestamp with time zone not null default now(),
  primary key (user_id, provider_id)
);

alter table public.saved_providers enable row level security;
revoke update, truncate on public.saved_providers from anon, authenticated;
revoke select, insert, delete on public.saved_providers from anon;

drop policy if exists "Users manage their saved providers" on public.saved_providers;
create policy "Users manage their saved providers" on public.saved_providers
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 4. Today's doses, logging a dose, adherence
-- ---------------------------------------------------------------------------
-- Every scheduled dose of the caller's active prescriptions on `p_date` (Montréal) and its status:
-- taken / skipped (logged), pending (later today), due (within the last hour), missed (older, not logged).
create or replace function public.get_dose_schedule(p_date date default null, p_now timestamp with time zone default now())
returns table (
  prescription_id uuid,
  medication_name text,
  dosage text,
  unit text,
  scheduled_for timestamp with time zone,
  status text
)
language sql stable
set search_path = ''
as $$
  with params as (
    select coalesce(p_date, (p_now at time zone 'America/Montreal')::date) as day
  ),
  slots as (
    select p.id, p.medication_name, p.dosage, p.unit,
           ((params.day + t.dose_time) at time zone 'America/Montreal') as scheduled_for
    from public.prescriptions p
    cross join params
    cross join lateral unnest(p.dose_times) as t(dose_time)
    where p.user_id = auth.uid() and p.is_active
      and p.start_date <= params.day and (p.end_date is null or p.end_date >= params.day)
  )
  select s.id, s.medication_name, s.dosage, s.unit, s.scheduled_for,
         case
           when l.status is not null then l.status
           when s.scheduled_for > p_now then 'pending'
           when s.scheduled_for > p_now - interval '1 hour' then 'due'
           else 'missed'
         end
  from slots s
  left join public.dose_logs l on l.prescription_id = s.id and l.scheduled_for = s.scheduled_for
  order by s.scheduled_for, s.medication_name;
$$;

-- Logs (or changes) one scheduled dose. Runs as the caller, so the dose-log policies apply too.
create or replace function public.log_dose(p_prescription_id uuid, p_scheduled_for timestamp with time zone, p_status text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_local timestamp := p_scheduled_for at time zone 'America/Montreal';
begin
  if p_status is null or p_status not in ('taken', 'skipped') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.prescriptions p
    where p.id = p_prescription_id and p.user_id = auth.uid()
      and v_local::time = any (p.dose_times)
      and v_local::date between p.start_date and coalesce(p.end_date, 'infinity'::date)
  ) then
    raise exception 'not a scheduled dose' using errcode = '22023';
  end if;
  if p_scheduled_for > now() + interval '12 hours' then
    raise exception 'too early to log this dose' using errcode = '22023';
  end if;

  insert into public.dose_logs (user_id, prescription_id, logged_at, taken_at, status, scheduled_for)
  values (auth.uid(), p_prescription_id, now(), case when p_status = 'taken' then now() end, p_status, p_scheduled_for)
  on conflict (prescription_id, scheduled_for) where scheduled_for is not null
  do update set status = excluded.status, logged_at = excluded.logged_at, taken_at = excluded.taken_at
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.log_dose(uuid, timestamp with time zone, text) from public, anon;
grant execute on function public.log_dose(uuid, timestamp with time zone, text) to authenticated;

-- Doses due in the last `p_days` days (up to an hour ago), per prescription.
create or replace function public.get_adherence(p_days integer default 30, p_now timestamp with time zone default now())
returns table (
  prescription_id uuid,
  medication_name text,
  scheduled integer,
  taken integer,
  skipped integer,
  missed integer
)
language sql stable
set search_path = ''
as $$
  with params as (
    select (p_now at time zone 'America/Montreal')::date as today,
           greatest(1, least(coalesce(p_days, 30), 365)) as days
  ),
  slots as (
    select p.id, p.medication_name, ((g.day::date + t.dose_time) at time zone 'America/Montreal') as scheduled_for
    from public.prescriptions p
    cross join params
    cross join lateral generate_series((params.today - (params.days - 1))::timestamp, params.today::timestamp, interval '1 day') as g(day)
    cross join lateral unnest(p.dose_times) as t(dose_time)
    where p.user_id = auth.uid()
      and g.day::date >= p.start_date and (p.end_date is null or g.day::date <= p.end_date)
  )
  select s.id, s.medication_name, count(*)::int,
         (count(*) filter (where l.status = 'taken'))::int,
         (count(*) filter (where l.status = 'skipped'))::int,
         (count(*) filter (where l.status is null or l.status = 'missed'))::int
  from slots s
  left join public.dose_logs l on l.prescription_id = s.id and l.scheduled_for = s.scheduled_for
  where s.scheduled_for <= p_now - interval '1 hour'
  group by s.id, s.medication_name
  order by s.medication_name;
$$;

-- ---------------------------------------------------------------------------
-- 5. Scheduled jobs
-- ---------------------------------------------------------------------------
-- A reminder for each dose missed by 1 to 3 hours (today or yesterday, Montréal time), sent once.
create or replace function private.run_dose_reminders(p_now timestamp with time zone default now())
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_today date := (p_now at time zone 'America/Montreal')::date;
begin
  insert into public.notifications (user_id, kind, data, dedupe_key)
  select p.user_id, 'dose_missed',
         jsonb_build_object('prescription_id', p.id, 'medication_name', p.medication_name, 'scheduled_for', s.scheduled_for),
         'dose_missed:' || p.id || ':' || extract(epoch from s.scheduled_for)::bigint
  from public.prescriptions p
  cross join lateral unnest(p.dose_times) as t(dose_time)
  cross join lateral (values (v_today), (v_today - 1)) as d(day)
  cross join lateral (select ((d.day + t.dose_time) at time zone 'America/Montreal') as scheduled_for) s
  where p.is_active
    and d.day between p.start_date and coalesce(p.end_date, 'infinity'::date)
    and s.scheduled_for between p_now - interval '3 hours' and p_now - interval '1 hour'
    and not exists (select 1 from public.dose_logs l where l.prescription_id = p.id and l.scheduled_for = s.scheduled_for)
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- "Running low": supply ends within 7 days. Sent once per supply end date.
create or replace function private.run_supply_alerts(p_now timestamp with time zone default now())
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_today date := (p_now at time zone 'America/Montreal')::date;
begin
  insert into public.notifications (user_id, kind, data, dedupe_key)
  select p.user_id, 'supply_low',
         jsonb_build_object('prescription_id', p.id, 'medication_name', p.medication_name, 'supply_end_date', p.supply_end_date),
         'supply_low:' || p.id || ':' || p.supply_end_date
  from public.prescriptions p
  where p.is_active and p.supply_end_date between v_today and v_today + 7
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- On Supabase, pg_cron runs the jobs (times in UTC: 13:00 UTC ≈ 8–9 a.m. in Montréal).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('health-y-dose-reminders', '*/15 * * * *', 'select private.run_dose_reminders()');
    perform cron.schedule('health-y-supply-alerts', '0 13 * * *', 'select private.run_supply_alerts()');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Header summary and data export
-- ---------------------------------------------------------------------------
create or replace function public.get_my_account_summary()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'is_admin', exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin'),
    'portal_provider_count', 0,
    'unread_notifications', (select count(*) from public.notifications where user_id = auth.uid() and read_at is null)
  );
$$;

-- Everything we hold about the caller (Law 25 / right of access). Later migrations add sections.
create or replace function public.export_my_data()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'prescriptions', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from public.prescriptions p where p.user_id = auth.uid()), '[]'::jsonb),
    'dose_logs', coalesce((select jsonb_agg(to_jsonb(l) order by l.logged_at) from public.dose_logs l where l.user_id = auth.uid()), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at) from public.notifications n where n.user_id = auth.uid()), '[]'::jsonb),
    'saved_providers', coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at) from public.saved_providers s where s.user_id = auth.uid()), '[]'::jsonb),
    'listing_reports', coalesce((select jsonb_agg(jsonb_build_object('provider_id', r.provider_id, 'kind', r.kind, 'message', r.message, 'status', r.status, 'created_at', r.created_at) order by r.created_at) from public.listing_reports r where r.reporter_id = auth.uid()), '[]'::jsonb),
    'audit_log', coalesce((select jsonb_agg(to_jsonb(a) order by a.occurred_at) from public.audit_log a where a.subject_user_id = auth.uid() or a.actor_id = auth.uid()), '[]'::jsonb)
  );
$$;

revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- Close every private function to everyone except explicit grants (see 003).
revoke execute on all functions in schema private from public;
