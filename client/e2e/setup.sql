-- Starting data for the end-to-end checks, run by the stand-in after the migrations and seeds
-- (with --admin admin@example.com). The checks create everything else themselves.

-- Pat has a "running low" notification.
insert into public.notifications (user_id, kind, data)
values ('11111111-1111-4111-8111-111111111111', 'supply_low',
        jsonb_build_object('medication_name', 'Metformin', 'supply_end_date', (now() at time zone 'America/Montreal')::date + 5));

-- The first partner pharmacy delivers, and the admin works there.
update public.providers set offers_delivery = true
where id = (select id from public.providers where is_partner and type = 'pharmacy' order by name limit 1);

insert into public.provider_members (provider_id, user_id, role)
select (select id from public.providers where is_partner and type = 'pharmacy' order by name limit 1), id, 'owner'
from auth.users where email = 'admin@example.com';
