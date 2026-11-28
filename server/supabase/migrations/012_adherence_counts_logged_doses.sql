-- 012: adherence counts a dose as soon as it's logged.
-- Since 011, a dose can be marked taken or skipped before its time. Adherence (006) still only
-- counted doses due at least an hour ago, so a dose taken early showed up only later. Now a logged
-- dose counts right away. One that isn't logged still counts only an hour after it was due, when
-- it becomes "missed". Same signature as before, so the grants stay.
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
  where s.scheduled_for <= p_now - interval '1 hour' or l.status is not null
  group by s.id, s.medication_name
  order by s.medication_name;
$$;

revoke execute on all functions in schema private from public;
