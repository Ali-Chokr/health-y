-- Demo account data for `npm run demo` (client/). Run by the stand-in after the migrations and
-- seeds, with --admin admin@example.com. Fictional, like the rest of the demo data.
--   pat@example.com    two medications (one confirmed by a clinic, running low), a week of doses,
--                      a booking waiting for the clinic, two saved places, a notification.
--   admin@example.com  admin, and owner of a partner clinic (the one Pat booked) and a partner pharmacy.

-- Dates are Montréal dates: the database runs in UTC, where the evening is already tomorrow.
create temporary table demo as
select
  (now() at time zone 'America/Montreal')::date as today,
  '11111111-1111-4111-8111-111111111111'::uuid as pat,
  (select id from auth.users where email = 'admin@example.com') as admin,
  (select p.id from public.providers p
   where p.is_partner and p.type <> 'pharmacy'
     and exists (select 1 from public.appointment_slots s where s.provider_id = p.id)
   order by p.name limit 1) as clinic,
  (select id from public.providers where is_partner and type = 'pharmacy' order by name limit 1) as pharmacy;

update public.providers set offers_delivery = true where id = (select pharmacy from demo);

insert into public.provider_members (provider_id, user_id, role)
select pharmacy, admin, 'owner' from demo
union all
select clinic, admin, 'owner' from demo;

insert into public.prescriptions (user_id, medication_id, medication_name, dosage, unit, frequency, frequency_per_day, dose_times,
    start_date, supply_end_date, quantity, source, prescriber_provider_id, confirmed_at)
select d.pat, m.id, 'Metformin', '500', 'mg', 'Matin et soir', 2, '{08:00,20:00}', d.today - 30, d.today + 5, '60 comprimés',
    'partner_confirmed', d.clinic, now() - interval '20 days'
from demo d, public.medications m where m.name = 'Metformin';

insert into public.prescriptions (user_id, medication_id, medication_name, dosage, unit, frequency, frequency_per_day, dose_times,
    start_date, supply_end_date)
select d.pat, m.id, 'Atorvastatin', '20', 'mg', 'Le soir', 1, '{21:00}', d.today - 60, d.today + 40
from demo d, public.medications m where m.name = 'Atorvastatin';

-- The 7 days before today: one evening dose missed, one morning dose skipped, the rest taken.
-- Today's doses are left for you to log.
insert into public.dose_logs (user_id, prescription_id, logged_at, taken_at, status, scheduled_for)
select p.user_id, p.id, x.s, case when x.st = 'taken' then x.s + interval '10 minutes' end, x.st, x.s
from public.prescriptions p,
lateral (
  select (((select today from demo) - d) + t) at time zone 'America/Montreal' as s,
         case when d = 2 and t = '20:00'::time then 'missed' when d = 4 and t = '08:00'::time then 'skipped' else 'taken' end as st
  from generate_series(1, 7) d, unnest(p.dose_times) t
) x
where p.user_id = (select pat from demo);

insert into public.appointments (slot_id, provider_id, patient_id, reason, status)
select s.id, s.provider_id, d.pat, 'Douleur au genou', 'requested'
from demo d
join public.appointment_slots s on s.provider_id = d.clinic
where s.status = 'open' and s.starts_at > now() + interval '2 days'
order by s.starts_at limit 1;

update public.appointment_slots set status = 'booked' where id in (select slot_id from public.appointments);

insert into public.saved_providers (user_id, provider_id)
select pat, clinic from demo
union all
select pat, pharmacy from demo;

insert into public.notifications (user_id, kind, data)
select pat, 'supply_low', jsonb_build_object('medication_name', 'Metformin', 'supply_end_date', today + 5) from demo;

drop table demo;
