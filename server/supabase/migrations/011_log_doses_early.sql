-- 011: log a dose as taken or skipped at any time on its day.
-- Migration 006 accepted a dose only from 12 hours before it was due, so in the morning the
-- evening dose couldn't be logged yet. Doses from today or earlier (Montréal time) are now
-- accepted, and so are doses in the next 12 hours, for those just after midnight. Later doses
-- are still refused. Same signature as before, so the grants stay.
create or replace function public.log_dose(p_prescription_id uuid, p_scheduled_for timestamp with time zone, p_status text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_local timestamp := p_scheduled_for at time zone 'America/Montreal';
  v_today date := (now() at time zone 'America/Montreal')::date;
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
  if v_local::date > v_today and p_scheduled_for > now() + interval '12 hours' then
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

revoke execute on all functions in schema private from public;
