-- 007: Partner pilot — claiming a listing, the partner portal, appointment slots and booking.
-- Every write goes through a server function: it checks the caller's role, checks the step
-- is valid from the current status, changes the data, writes the audit log and notifies.

-- ---------------------------------------------------------------------------
-- 1. Who manages which listing
-- ---------------------------------------------------------------------------
create table if not exists public.provider_members (
  provider_id uuid not null references public.providers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  created_at timestamp with time zone not null default now(),
  primary key (provider_id, user_id)
);

create index if not exists provider_members_user_idx on public.provider_members (user_id);

create or replace function private.is_member(p_provider_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.provider_members where provider_id = p_provider_id and user_id = auth.uid());
$$;

alter table public.provider_members enable row level security;
revoke insert, update, delete, truncate on public.provider_members from anon, authenticated;
revoke select on public.provider_members from anon;

drop policy if exists "Members see their organisation's team" on public.provider_members;
create policy "Members see their organisation's team" on public.provider_members
  for select to authenticated using (user_id = (select auth.uid()) or private.is_member(provider_id));

-- ---------------------------------------------------------------------------
-- 2. Claims: asking to manage a listing
-- ---------------------------------------------------------------------------
create table if not exists public.partner_claims (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  role_title text not null check (char_length(role_title) between 2 and 120),
  -- Checked by an admin against the order's public register.
  professional_order text check (char_length(professional_order) <= 120),
  permit_number text check (char_length(permit_number) <= 40),
  phone text check (char_length(phone) <= 30),
  message text check (char_length(message) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamp with time zone not null default now(),
  reviewed_at timestamp with time zone,
  reviewed_by uuid,
  review_note text
);

create unique index if not exists partner_claims_one_pending
  on public.partner_claims (provider_id, user_id) where status = 'pending';

alter table public.partner_claims enable row level security;
revoke insert, update, delete, truncate on public.partner_claims from anon, authenticated;
revoke select on public.partner_claims from anon;

drop policy if exists "Claimants and admins see claims" on public.partner_claims;
create policy "Claimants and admins see claims" on public.partner_claims
  for select to authenticated using (user_id = (select auth.uid()) or private.has_role('admin'));

create or replace function public.submit_partner_claim(
  p_provider_id uuid,
  p_contact_name text,
  p_role_title text,
  p_professional_order text default null,
  p_permit_number text default null,
  p_phone text default null,
  p_message text default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from public.providers where id = p_provider_id and is_active) then
    raise exception 'provider not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.provider_members where provider_id = p_provider_id and user_id = auth.uid()) then
    raise exception 'already a member' using errcode = '23505';
  end if;

  insert into public.partner_claims (provider_id, user_id, contact_name, role_title, professional_order, permit_number, phone, message)
  values (p_provider_id, auth.uid(), btrim(p_contact_name), btrim(p_role_title), nullif(btrim(p_professional_order), ''),
          nullif(btrim(p_permit_number), ''), nullif(btrim(p_phone), ''), nullif(btrim(p_message), ''))
  returning id into v_id;

  perform private.log_audit('partner_claim.submitted', 'partner_claims', v_id, null, jsonb_build_object('provider_id', p_provider_id));
  return v_id;
end;
$$;

create or replace function public.review_partner_claim(p_claim_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_claim public.partner_claims;
  v_provider_name text;
begin
  if not private.has_role('admin') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into v_claim from public.partner_claims where id = p_claim_id for update;
  if not found then
    raise exception 'claim not found' using errcode = 'P0002';
  end if;
  if v_claim.status <> 'pending' then
    raise exception 'claim is already %', v_claim.status using errcode = 'P0001';
  end if;

  update public.partner_claims
  set status = case when p_approve then 'approved' else 'rejected' end,
      reviewed_at = now(), reviewed_by = auth.uid(), review_note = nullif(btrim(p_note), '')
  where id = p_claim_id;

  select name into v_provider_name from public.providers where id = v_claim.provider_id;

  if p_approve then
    insert into public.provider_members (provider_id, user_id, role)
    values (v_claim.provider_id, v_claim.user_id, 'owner')
    on conflict (provider_id, user_id) do nothing;
    update public.providers set is_partner = true, updated_at = now() where id = v_claim.provider_id;
  end if;

  perform private.log_audit(case when p_approve then 'partner_claim.approved' else 'partner_claim.rejected' end,
                            'partner_claims', p_claim_id, v_claim.user_id, jsonb_build_object('provider_id', v_claim.provider_id));
  perform private.notify(v_claim.user_id, case when p_approve then 'claim_approved' else 'claim_rejected' end,
                         jsonb_build_object('provider_id', v_claim.provider_id, 'provider_name', v_provider_name));
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Portal: partners maintain their own listing
-- ---------------------------------------------------------------------------
create or replace function private.require_member(p_provider_id uuid)
returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.provider_members where provider_id = p_provider_id and user_id = auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.portal_update_listing(
  p_provider_id uuid,
  p_phone text,
  p_email text,
  p_website text,
  p_booking_url text,
  p_languages text[],
  p_wheelchair_accessible boolean,
  p_description_fr text,
  p_description_en text,
  p_booking_enabled boolean,
  p_offers_delivery boolean
)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_provider_id);
  if p_languages is null or cardinality(p_languages) = 0 then
    raise exception 'at least one language' using errcode = '22023';
  end if;

  update public.providers set
    phone = nullif(btrim(p_phone), ''),
    email = nullif(btrim(p_email), ''),
    website = nullif(btrim(p_website), ''),
    booking_url = nullif(btrim(p_booking_url), ''),
    languages = p_languages,
    wheelchair_accessible = p_wheelchair_accessible,
    description_fr = nullif(btrim(p_description_fr), ''),
    description_en = nullif(btrim(p_description_en), ''),
    booking_enabled = coalesce(p_booking_enabled, false),
    offers_delivery = coalesce(p_offers_delivery, false) and type = 'pharmacy',
    last_verified_at = now(),
    updated_at = now()
  where id = p_provider_id;

  perform private.log_audit('provider.listing_updated', 'providers', p_provider_id);
end;
$$;

create or replace function public.portal_update_service(
  p_provider_id uuid,
  p_specialty_code text,
  p_accepting_new_patients boolean,
  p_price_from_cents integer,
  p_wait_days integer
)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_provider_id);
  if p_price_from_cents < 0 or p_wait_days < 0 or p_wait_days > 365 then
    raise exception 'invalid value' using errcode = '22023';
  end if;
  update public.provider_services
  set accepting_new_patients = p_accepting_new_patients, price_from_cents = p_price_from_cents, wait_days = p_wait_days
  where provider_id = p_provider_id and specialty_code = p_specialty_code;
  if not found then
    raise exception 'service not found' using errcode = 'P0002';
  end if;
  perform private.log_audit('provider.service_updated', 'providers', p_provider_id, null, jsonb_build_object('specialty_code', p_specialty_code));
end;
$$;

-- Replaces the week's opening hours: [{"weekday": 1, "opens": "09:00", "closes": "17:00"}, …]
create or replace function public.portal_set_hours(p_provider_id uuid, p_hours jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_provider_id);
  if jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) > 21 then
    raise exception 'invalid hours' using errcode = '22023';
  end if;
  delete from public.opening_hours where provider_id = p_provider_id;
  insert into public.opening_hours (provider_id, weekday, opens, closes)
  select p_provider_id, (h ->> 'weekday')::smallint, (h ->> 'opens')::time, (h ->> 'closes')::time
  from jsonb_array_elements(p_hours) as h;
  update public.providers set last_verified_at = now(), updated_at = now() where id = p_provider_id;
  perform private.log_audit('provider.hours_updated', 'providers', p_provider_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Appointment slots and bookings
-- ---------------------------------------------------------------------------
create table if not exists public.appointment_slots (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers(id) on delete cascade,
  specialty_code text not null references public.specialties(code),
  starts_at timestamp with time zone not null,
  ends_at timestamp with time zone not null,
  status text not null default 'open' check (status in ('open', 'booked', 'cancelled')),
  created_by uuid,
  created_at timestamp with time zone not null default now(),
  check (ends_at > starts_at)
);

create index if not exists appointment_slots_provider_idx on public.appointment_slots (provider_id, starts_at);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references public.appointment_slots(id) on delete restrict,
  provider_id uuid not null references public.providers(id) on delete cascade,
  patient_id uuid not null references auth.users(id) on delete cascade,
  reason text check (char_length(reason) <= 500),
  status text not null default 'requested'
    check (status in ('requested', 'confirmed', 'declined', 'cancelled_by_patient', 'cancelled_by_provider', 'completed')),
  provider_note text check (char_length(provider_note) <= 500),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

-- At most one active booking per slot, even if two requests race.
create unique index if not exists appointments_one_active_per_slot
  on public.appointments (slot_id) where status in ('requested', 'confirmed');
create index if not exists appointments_patient_idx on public.appointments (patient_id, created_at desc);
create index if not exists appointments_provider_idx on public.appointments (provider_id, status);

alter table public.appointment_slots enable row level security;
alter table public.appointments enable row level security;
revoke insert, update, delete, truncate on public.appointment_slots, public.appointments from anon, authenticated;
revoke select on public.appointments from anon;

-- Anyone can see open future slots of partners who accept online booking; staff see all of theirs.
drop policy if exists "Open slots are public" on public.appointment_slots;
create policy "Open slots are public" on public.appointment_slots for select
  using (
    (status = 'open' and starts_at > now() and exists (
      select 1 from public.providers p where p.id = provider_id and p.is_partner and p.booking_enabled and p.is_active))
    or private.is_member(provider_id)
  );

-- Booking shares the appointment with that clinic; nothing else of the patient's is visible to it.
drop policy if exists "Patients and the clinic see the appointment" on public.appointments;
create policy "Patients and the clinic see the appointment" on public.appointments for select to authenticated
  using (patient_id = (select auth.uid()) or private.is_member(provider_id));

create or replace function public.book_slot(p_slot_id uuid, p_reason text default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_slot public.appointment_slots;
  v_provider public.providers;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if char_length(p_reason) > 500 then
    raise exception 'reason too long' using errcode = '22001';
  end if;

  -- Lock the slot so two people can't book it at the same time.
  select * into v_slot from public.appointment_slots where id = p_slot_id for update;
  if not found then
    raise exception 'slot not found' using errcode = 'P0002';
  end if;
  select * into v_provider from public.providers where id = v_slot.provider_id;
  if not (v_provider.is_partner and v_provider.booking_enabled and v_provider.is_active) then
    raise exception 'online booking is not available here' using errcode = 'P0001';
  end if;
  if v_slot.status <> 'open' then
    raise exception 'slot no longer available' using errcode = 'P0001';
  end if;
  if v_slot.starts_at < now() + interval '1 hour' then
    raise exception 'slot is too soon to book online' using errcode = 'P0001';
  end if;

  insert into public.appointments (slot_id, provider_id, patient_id, reason)
  values (p_slot_id, v_slot.provider_id, auth.uid(), nullif(btrim(p_reason), ''))
  returning id into v_id;
  update public.appointment_slots set status = 'booked' where id = p_slot_id;

  perform private.log_audit('appointment.requested', 'appointments', v_id, auth.uid(), jsonb_build_object('provider_id', v_slot.provider_id));
  perform private.notify(auth.uid(), 'appointment_requested',
    jsonb_build_object('appointment_id', v_id, 'provider_id', v_provider.id, 'provider_name', v_provider.name, 'starts_at', v_slot.starts_at));
  perform private.notify(m.user_id, 'portal_booking_requested',
    jsonb_build_object('appointment_id', v_id, 'provider_id', v_provider.id, 'provider_name', v_provider.name, 'starts_at', v_slot.starts_at))
  from public.provider_members m where m.provider_id = v_provider.id;
  return v_id;
end;
$$;

-- Frees a slot again if it's still in the future.
create or replace function private.release_slot(p_slot_id uuid)
returns void
language sql security definer
set search_path = ''
as $$
  update public.appointment_slots set status = case when starts_at > now() then 'open' else 'cancelled' end
  where id = p_slot_id and status = 'booked';
$$;

create or replace function public.cancel_appointment(p_appointment_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_appointment public.appointments;
begin
  select * into v_appointment from public.appointments where id = p_appointment_id for update;
  if not found or v_appointment.patient_id is distinct from auth.uid() then
    raise exception 'appointment not found' using errcode = 'P0002';
  end if;
  if v_appointment.status not in ('requested', 'confirmed') then
    raise exception 'appointment is already %', v_appointment.status using errcode = 'P0001';
  end if;

  update public.appointments set status = 'cancelled_by_patient', updated_at = now() where id = p_appointment_id;
  perform private.release_slot(v_appointment.slot_id);
  perform private.log_audit('appointment.cancelled_by_patient', 'appointments', p_appointment_id, v_appointment.patient_id);
end;
$$;

-- confirm / decline (requested) · cancel / complete (confirmed)
create or replace function public.portal_respond_appointment(p_appointment_id uuid, p_action text, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_appointment public.appointments;
  v_next text;
  v_kind text;
  v_provider_name text;
  v_starts_at timestamp with time zone;
begin
  select * into v_appointment from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'appointment not found' using errcode = 'P0002';
  end if;
  perform private.require_member(v_appointment.provider_id);

  v_next := case
    when v_appointment.status = 'requested' and p_action = 'confirm' then 'confirmed'
    when v_appointment.status = 'requested' and p_action = 'decline' then 'declined'
    when v_appointment.status = 'confirmed' and p_action = 'cancel' then 'cancelled_by_provider'
    when v_appointment.status = 'confirmed' and p_action = 'complete' then 'completed'
  end;
  if v_next is null then
    raise exception 'cannot % an appointment that is %', p_action, v_appointment.status using errcode = 'P0001';
  end if;

  update public.appointments set status = v_next, provider_note = nullif(btrim(p_note), ''), updated_at = now()
  where id = p_appointment_id;
  if v_next in ('declined', 'cancelled_by_provider') then
    perform private.release_slot(v_appointment.slot_id);
  end if;

  select p.name, s.starts_at into v_provider_name, v_starts_at
  from public.providers p, public.appointment_slots s
  where p.id = v_appointment.provider_id and s.id = v_appointment.slot_id;

  perform private.log_audit('appointment.' || v_next, 'appointments', p_appointment_id, v_appointment.patient_id);
  v_kind := case v_next when 'confirmed' then 'appointment_confirmed' when 'declined' then 'appointment_declined'
                        when 'cancelled_by_provider' then 'appointment_cancelled' end;
  if v_kind is not null then
    perform private.notify(v_appointment.patient_id, v_kind,
      jsonb_build_object('appointment_id', p_appointment_id, 'provider_id', v_appointment.provider_id,
                         'provider_name', v_provider_name, 'starts_at', v_starts_at));
  end if;
end;
$$;

-- Creates slots every `p_duration_minutes` between two times on one day (Montréal time),
-- skipping times that overlap existing slots. Returns how many were created.
create or replace function public.portal_create_slots(
  p_provider_id uuid,
  p_specialty_code text,
  p_date date,
  p_start time,
  p_end time,
  p_duration_minutes integer
)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.require_member(p_provider_id);
  if p_duration_minutes is null or p_duration_minutes not between 10 and 240 or p_end <= p_start then
    raise exception 'invalid time range' using errcode = '22023';
  end if;
  if p_date < (now() at time zone 'America/Montreal')::date or p_date > (now() at time zone 'America/Montreal')::date + 120 then
    raise exception 'date out of range' using errcode = '22023';
  end if;
  if not exists (select 1 from public.provider_services where provider_id = p_provider_id and specialty_code = p_specialty_code) then
    raise exception 'service not offered here' using errcode = '22023';
  end if;

  insert into public.appointment_slots (provider_id, specialty_code, starts_at, ends_at, created_by)
  select p_provider_id, p_specialty_code, s.starts_at, s.starts_at + make_interval(mins => p_duration_minutes), auth.uid()
  from (
    -- Local wall-clock times of that day, converted from Montréal time.
    select (g.local_time at time zone 'America/Montreal') as starts_at
    from generate_series(p_date + p_start, p_date + p_end - make_interval(mins => p_duration_minutes),
                         make_interval(mins => p_duration_minutes)) as g(local_time)
    limit 48
  ) s
  where not exists (
    select 1 from public.appointment_slots e
    where e.provider_id = p_provider_id and e.status <> 'cancelled'
      and e.starts_at < s.starts_at + make_interval(mins => p_duration_minutes) and e.ends_at > s.starts_at
  );
  get diagnostics v_count = row_count;
  perform private.log_audit('provider.slots_created', 'providers', p_provider_id, null, jsonb_build_object('count', v_count, 'date', p_date));
  return v_count;
end;
$$;

create or replace function public.portal_cancel_slot(p_slot_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_slot public.appointment_slots;
begin
  select * into v_slot from public.appointment_slots where id = p_slot_id for update;
  if not found then
    raise exception 'slot not found' using errcode = 'P0002';
  end if;
  perform private.require_member(v_slot.provider_id);
  if v_slot.status <> 'open' then
    raise exception 'only open slots can be removed' using errcode = 'P0001';
  end if;
  update public.appointment_slots set status = 'cancelled' where id = p_slot_id;
end;
$$;

-- The clinic's view of its appointments, with the patient's contact details (shared by booking).
create or replace function public.portal_list_appointments(p_provider_id uuid, p_from timestamp with time zone default now() - interval '1 day')
returns table (
  id uuid,
  status text,
  reason text,
  provider_note text,
  starts_at timestamp with time zone,
  ends_at timestamp with time zone,
  specialty_code text,
  patient_email text,
  patient_name text,
  created_at timestamp with time zone
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_provider_id);
  return query
    select a.id, a.status, a.reason, a.provider_note, s.starts_at, s.ends_at, s.specialty_code, pr.email, pr.full_name, a.created_at
    from public.appointments a
    join public.appointment_slots s on s.id = a.slot_id
    left join public.profiles pr on pr.id = a.patient_id
    where a.provider_id = p_provider_id and s.starts_at >= p_from
    order by s.starts_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Permissions for the new functions
-- ---------------------------------------------------------------------------
revoke execute on function public.submit_partner_claim(uuid, text, text, text, text, text, text) from public, anon;
revoke execute on function public.review_partner_claim(uuid, boolean, text) from public, anon;
revoke execute on function public.portal_update_listing(uuid, text, text, text, text, text[], boolean, text, text, boolean, boolean) from public, anon;
revoke execute on function public.portal_update_service(uuid, text, boolean, integer, integer) from public, anon;
revoke execute on function public.portal_set_hours(uuid, jsonb) from public, anon;
revoke execute on function public.book_slot(uuid, text) from public, anon;
revoke execute on function public.cancel_appointment(uuid) from public, anon;
revoke execute on function public.portal_respond_appointment(uuid, text, text) from public, anon;
revoke execute on function public.portal_create_slots(uuid, text, date, time, time, integer) from public, anon;
revoke execute on function public.portal_cancel_slot(uuid) from public, anon;
revoke execute on function public.portal_list_appointments(uuid, timestamp with time zone) from public, anon;
grant execute on function
  public.submit_partner_claim(uuid, text, text, text, text, text, text),
  public.review_partner_claim(uuid, boolean, text),
  public.portal_update_listing(uuid, text, text, text, text, text[], boolean, text, text, boolean, boolean),
  public.portal_update_service(uuid, text, boolean, integer, integer),
  public.portal_set_hours(uuid, jsonb),
  public.book_slot(uuid, text),
  public.cancel_appointment(uuid),
  public.portal_respond_appointment(uuid, text, text),
  public.portal_create_slots(uuid, text, date, time, time, integer),
  public.portal_cancel_slot(uuid),
  public.portal_list_appointments(uuid, timestamp with time zone)
to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Header summary and data export include the new data
-- ---------------------------------------------------------------------------
create or replace function public.get_my_account_summary()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'is_admin', exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin'),
    'portal_provider_count', (select count(*) from public.provider_members where user_id = auth.uid()),
    'unread_notifications', (select count(*) from public.notifications where user_id = auth.uid() and read_at is null)
  );
$$;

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
    'appointments', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at) from public.appointments a where a.patient_id = auth.uid()), '[]'::jsonb),
    'partner_claims', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.partner_claims c where c.user_id = auth.uid()), '[]'::jsonb),
    'listing_reports', coalesce((select jsonb_agg(jsonb_build_object('provider_id', r.provider_id, 'kind', r.kind, 'message', r.message, 'status', r.status, 'created_at', r.created_at) order by r.created_at) from public.listing_reports r where r.reporter_id = auth.uid()), '[]'::jsonb),
    'audit_log', coalesce((select jsonb_agg(to_jsonb(a) order by a.occurred_at) from public.audit_log a where a.subject_user_id = auth.uid() or a.actor_id = auth.uid()), '[]'::jsonb)
  );
$$;

-- Used by RLS policies, including the public slots policy (returns false for visitors).
grant execute on function private.is_member(uuid) to anon, authenticated;

-- Close every private function to everyone except explicit grants (see 003).
revoke execute on all functions in schema private from public;
