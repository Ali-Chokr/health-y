-- 010: patients see the time of the slots they booked; each place can describe its own services.

-- ---------------------------------------------------------------------------
-- 1. A booked slot stays visible to the patient who booked it
-- ---------------------------------------------------------------------------
-- Until now only open slots (and the clinic's own) were readable, so once a slot was booked
-- the patient's appointment lost its date and was listed as past.
drop policy if exists "Patients see the slots they booked" on public.appointment_slots;
create policy "Patients see the slots they booked" on public.appointment_slots for select to authenticated
  using (exists (
    select 1 from public.appointments a
    where a.slot_id = appointment_slots.id and a.patient_id = (select auth.uid())
  ));

create index if not exists appointments_slot_idx on public.appointments (slot_id);

-- The API never needs to say which staff member created a slot.
revoke select on public.appointment_slots from anon, authenticated;
grant select (id, provider_id, specialty_code, starts_at, ends_at, status, created_at) on public.appointment_slots to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. What a place says about each of its services
-- ---------------------------------------------------------------------------
alter table public.provider_services
  add column if not exists description_fr text check (char_length(description_fr) <= 1000),
  add column if not exists description_en text check (char_length(description_en) <= 1000);

-- Same as in 003, plus the service's own description and the general description of that kind of care.
create or replace function public.get_provider(p_id uuid, p_now timestamp with time zone default now())
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'provider', to_jsonb(pr),
    'open_now', private.is_open(pr.id, p_now),
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', s.specialty_code, 'kind', sp.kind, 'name_fr', sp.name_fr, 'name_en', sp.name_en,
               'specialty_description_fr', sp.description_fr, 'specialty_description_en', sp.description_en,
               'requires_referral', sp.requires_referral, 'coverage', s.coverage,
               'accepting_new_patients', s.accepting_new_patients,
               'price_from_cents', s.price_from_cents, 'wait_days', s.wait_days,
               'description_fr', s.description_fr, 'description_en', s.description_en)
             order by sp.kind, sp.name_fr)
      from public.provider_services s
      join public.specialties sp on sp.code = s.specialty_code
      where s.provider_id = pr.id), '[]'::jsonb),
    'hours', coalesce((
      select jsonb_agg(jsonb_build_object('weekday', h.weekday, 'opens', to_char(h.opens, 'HH24:MI'), 'closes', to_char(h.closes, 'HH24:MI'))
             order by h.weekday, h.opens)
      from public.opening_hours h
      where h.provider_id = pr.id), '[]'::jsonb)
  )
  from public.providers pr
  where pr.id = p_id and pr.is_active;
$$;

-- The portal's service form now also sends the two descriptions. The old five-argument
-- version is removed so a caller can't silently skip them.
drop function if exists public.portal_update_service(uuid, text, boolean, integer, integer);
create or replace function public.portal_update_service(
  p_provider_id uuid,
  p_specialty_code text,
  p_accepting_new_patients boolean,
  p_price_from_cents integer,
  p_wait_days integer,
  p_description_fr text,
  p_description_en text
)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_provider_id);
  if p_price_from_cents < 0 or p_wait_days < 0 or p_wait_days > 365
     or char_length(p_description_fr) > 1000 or char_length(p_description_en) > 1000 then
    raise exception 'invalid value' using errcode = '22023';
  end if;
  update public.provider_services
  set accepting_new_patients = p_accepting_new_patients, price_from_cents = p_price_from_cents, wait_days = p_wait_days,
      description_fr = nullif(btrim(p_description_fr), ''), description_en = nullif(btrim(p_description_en), '')
  where provider_id = p_provider_id and specialty_code = p_specialty_code;
  if not found then
    raise exception 'service not found' using errcode = 'P0002';
  end if;
  perform private.log_audit('provider.service_updated', 'providers', p_provider_id, null, jsonb_build_object('specialty_code', p_specialty_code));
end;
$$;

revoke execute on function public.portal_update_service(uuid, text, boolean, integer, integer, text, text) from public, anon;
grant execute on function public.portal_update_service(uuid, text, boolean, integer, integer, text, text) to authenticated;

revoke execute on all functions in schema private from public;
