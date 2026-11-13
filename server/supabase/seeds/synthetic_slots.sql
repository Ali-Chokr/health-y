-- Demo appointment slots for the synthetic partner clinics: weekdays for the next 14 days,
-- 9:00 to 12:00 every 30 minutes, for each clinic's first service. Dates follow today's date,
-- so re-run it to refresh. Requires synthetic_directory.sql.

delete from public.appointment_slots
where provider_id in (select id from public.providers where source = 'synthetic')
  and not exists (select 1 from public.appointments a where a.slot_id = appointment_slots.id);

insert into public.appointment_slots (provider_id, specialty_code, starts_at, ends_at)
select p.id, first_service.specialty_code,
       (t.local_time at time zone 'America/Montreal'),
       (t.local_time at time zone 'America/Montreal') + interval '30 minutes'
from public.providers p
cross join lateral (
  select s.specialty_code from public.provider_services s where s.provider_id = p.id order by s.specialty_code limit 1
) first_service
cross join generate_series((current_date + 1)::timestamp, (current_date + 14)::timestamp, interval '1 day') as d(day)
cross join lateral generate_series(d.day + time '09:00', d.day + time '11:30', interval '30 minutes') as t(local_time)
where p.source = 'synthetic' and p.is_partner and p.booking_enabled
  and extract(isodow from d.day) between 1 and 5;
