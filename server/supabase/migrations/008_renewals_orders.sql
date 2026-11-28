-- 008: Renewals and medication orders, with consent.
--
-- Anti-fraud rule: only a prescription a partner clinic has confirmed (`partner_confirmed`)
-- can be renewed through Health-y or ordered from a partner pharmacy. Patients can't mark
-- their own prescriptions as confirmed, and editing a confirmed prescription un-confirms it.
-- Clinics and pharmacies only see a patient's prescription when the patient asked them
-- (which records consent), and never after the patient withdraws it.

-- ---------------------------------------------------------------------------
-- 1. Confirmed prescriptions
-- ---------------------------------------------------------------------------
alter table public.prescriptions
  add column if not exists source text not null default 'self_entered',
  add column if not exists prescriber_provider_id uuid references public.providers(id) on delete set null,
  add column if not exists quantity text check (char_length(quantity) <= 100),
  add column if not exists confirmed_by uuid,
  add column if not exists confirmed_at timestamp with time zone;

alter table public.prescriptions drop constraint if exists prescriptions_source_check;
alter table public.prescriptions add constraint prescriptions_source_check
  check (source in ('self_entered', 'partner_confirmed'));

-- Patients write only these columns; confirmation fields are set by server functions.
revoke insert, update on public.prescriptions from anon, authenticated;
grant insert (user_id, medication_id, medication_name, dosage, unit, frequency, frequency_per_day, dose_times,
              start_date, end_date, supply_end_date, notes, is_active)
  on public.prescriptions to authenticated;
grant update (medication_id, medication_name, dosage, unit, frequency, frequency_per_day, dose_times,
              start_date, end_date, supply_end_date, notes, is_active, updated_at)
  on public.prescriptions to authenticated;

-- A patient changing what was confirmed (medication, dose, schedule) removes the confirmation.
-- Server functions run as the database owner, so their updates keep it.
create or replace function private.unconfirm_on_patient_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.source = 'partner_confirmed' and current_user = 'authenticated'
     and (new.medication_id, new.medication_name, new.dosage, new.unit, new.dose_times)
         is distinct from (old.medication_id, old.medication_name, old.dosage, old.unit, old.dose_times) then
    new.source := 'self_entered';
    new.confirmed_by := null;
    new.confirmed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists prescriptions_unconfirm_on_edit on public.prescriptions;
create trigger prescriptions_unconfirm_on_edit
  before update on public.prescriptions
  for each row execute function private.unconfirm_on_patient_edit();

-- ---------------------------------------------------------------------------
-- 2. Consent
-- ---------------------------------------------------------------------------
create table if not exists public.consents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users(id) on delete cascade,
  provider_id uuid not null references public.providers(id) on delete cascade,
  -- prescriptions: may see the prescriptions the patient sends them (confirmation, renewal, order)
  -- renewal_alerts: may be asked automatically to renew when a supply runs low
  scope text not null check (scope in ('prescriptions', 'renewal_alerts')),
  granted_at timestamp with time zone not null default now(),
  revoked_at timestamp with time zone,
  unique (patient_id, provider_id, scope)
);

alter table public.consents enable row level security;
revoke insert, update, delete, truncate on public.consents from anon, authenticated;
revoke select on public.consents from anon;

drop policy if exists "Patients and the provider see consents" on public.consents;
create policy "Patients and the provider see consents" on public.consents for select to authenticated
  using (patient_id = (select auth.uid()) or private.is_member(provider_id));

create or replace function private.has_consent(p_patient_id uuid, p_provider_id uuid, p_scope text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.consents
    where patient_id = p_patient_id and provider_id = p_provider_id and scope = p_scope and revoked_at is null
  );
$$;

create or replace function private.grant_consent(p_patient_id uuid, p_provider_id uuid, p_scope text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.consents (patient_id, provider_id, scope)
  values (p_patient_id, p_provider_id, p_scope)
  on conflict (patient_id, provider_id, scope) do update set granted_at = now(), revoked_at = null
  where public.consents.revoked_at is not null;
  -- Only log real changes (a new consent, or one granted again after being withdrawn).
  if found then
    perform private.log_audit('consent.granted', 'consents', null, p_patient_id,
                              jsonb_build_object('provider_id', p_provider_id, 'scope', p_scope));
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Asking a clinic to confirm a prescription
-- ---------------------------------------------------------------------------
create table if not exists public.prescription_confirmations (
  id uuid primary key default gen_random_uuid(),
  prescription_id uuid not null references public.prescriptions(id) on delete cascade,
  provider_id uuid not null references public.providers(id) on delete cascade,
  patient_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected', 'cancelled')),
  note text check (char_length(note) <= 500),
  created_at timestamp with time zone not null default now(),
  responded_at timestamp with time zone,
  responded_by uuid
);

create unique index if not exists prescription_confirmations_one_pending
  on public.prescription_confirmations (prescription_id) where status = 'pending';

-- ---------------------------------------------------------------------------
-- 4. Renewal requests
-- ---------------------------------------------------------------------------
create table if not exists public.renewal_requests (
  id uuid primary key default gen_random_uuid(),
  prescription_id uuid not null references public.prescriptions(id) on delete cascade,
  provider_id uuid not null references public.providers(id) on delete cascade,
  patient_id uuid not null references auth.users(id) on delete cascade,
  origin text not null default 'patient' check (origin in ('patient', 'automatic')),
  status text not null default 'pending' check (status in ('pending', 'renewed', 'appointment_needed', 'declined', 'cancelled')),
  note text check (char_length(note) <= 500),
  new_supply_end_date date,
  created_at timestamp with time zone not null default now(),
  responded_at timestamp with time zone,
  responded_by uuid
);

create unique index if not exists renewal_requests_one_pending
  on public.renewal_requests (prescription_id) where status = 'pending';

-- ---------------------------------------------------------------------------
-- 5. Medication orders at partner pharmacies
-- ---------------------------------------------------------------------------
create table if not exists public.medication_orders (
  id uuid primary key default gen_random_uuid(),
  prescription_id uuid not null references public.prescriptions(id) on delete cascade,
  pharmacy_id uuid not null references public.providers(id) on delete cascade,
  patient_id uuid not null references auth.users(id) on delete cascade,
  fulfilment text not null check (fulfilment in ('pickup', 'delivery')),
  -- Kept only while the order is in progress.
  delivery_address text check (char_length(delivery_address) <= 300),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'ready_for_pickup', 'out_for_delivery', 'completed', 'rejected', 'cancelled')),
  note text check (char_length(note) <= 500),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

create unique index if not exists medication_orders_one_active
  on public.medication_orders (prescription_id) where status in ('pending', 'accepted', 'ready_for_pickup', 'out_for_delivery');

alter table public.prescription_confirmations enable row level security;
alter table public.renewal_requests enable row level security;
alter table public.medication_orders enable row level security;
revoke insert, update, delete, truncate on public.prescription_confirmations, public.renewal_requests, public.medication_orders from anon, authenticated;
revoke select on public.prescription_confirmations, public.renewal_requests, public.medication_orders from anon;

drop policy if exists "Patient sees own confirmation requests" on public.prescription_confirmations;
create policy "Patient sees own confirmation requests" on public.prescription_confirmations for select to authenticated
  using (patient_id = (select auth.uid()));
drop policy if exists "Patient sees own renewal requests" on public.renewal_requests;
create policy "Patient sees own renewal requests" on public.renewal_requests for select to authenticated
  using (patient_id = (select auth.uid()));
drop policy if exists "Patient sees own orders" on public.medication_orders;
create policy "Patient sees own orders" on public.medication_orders for select to authenticated
  using (patient_id = (select auth.uid()));
-- Clinics and pharmacies read these through portal_list_* functions, which check consent.

-- ---------------------------------------------------------------------------
-- 6. Patient actions
-- ---------------------------------------------------------------------------
create or replace function private.owned_prescription(p_prescription_id uuid)
returns public.prescriptions
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.prescriptions;
begin
  select * into v from public.prescriptions where id = p_prescription_id and user_id = auth.uid();
  if not found then
    raise exception 'prescription not found' using errcode = 'P0002';
  end if;
  return v;
end;
$$;

create or replace function private.notify_members(p_provider_id uuid, p_kind text, p_data jsonb)
returns void
language sql security definer
set search_path = ''
as $$
  select private.notify(m.user_id, p_kind, p_data) from public.provider_members m where m.provider_id = p_provider_id;
$$;

create or replace function public.request_prescription_confirmation(p_prescription_id uuid, p_provider_id uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rx public.prescriptions := private.owned_prescription(p_prescription_id);
  v_provider public.providers;
  v_id uuid;
begin
  select * into v_provider from public.providers where id = p_provider_id and is_partner and is_active;
  if not found then
    raise exception 'this clinic does not use Health-y yet' using errcode = 'P0001';
  end if;
  if v_rx.source = 'partner_confirmed' then
    raise exception 'already confirmed' using errcode = 'P0001';
  end if;

  perform private.grant_consent(auth.uid(), p_provider_id, 'prescriptions');
  insert into public.prescription_confirmations (prescription_id, provider_id, patient_id)
  values (p_prescription_id, p_provider_id, auth.uid())
  returning id into v_id;

  perform private.log_audit('prescription.confirmation_requested', 'prescriptions', p_prescription_id, auth.uid(),
                            jsonb_build_object('provider_id', p_provider_id));
  perform private.notify_members(p_provider_id, 'portal_confirmation_requested',
    jsonb_build_object('provider_id', p_provider_id, 'provider_name', v_provider.name, 'medication_name', v_rx.medication_name));
  return v_id;
end;
$$;

-- To the prescriber by default; or to a partner pharmacy (pharmacists can extend some prescriptions).
create or replace function public.request_renewal(p_prescription_id uuid, p_provider_id uuid default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rx public.prescriptions := private.owned_prescription(p_prescription_id);
  v_target uuid := coalesce(p_provider_id, v_rx.prescriber_provider_id);
  v_provider public.providers;
  v_id uuid;
begin
  if v_rx.source <> 'partner_confirmed' then
    raise exception 'only confirmed prescriptions can be renewed here' using errcode = 'P0001';
  end if;
  select * into v_provider from public.providers where id = v_target and is_partner and is_active;
  if not found then
    raise exception 'this clinic does not use Health-y yet' using errcode = 'P0001';
  end if;
  if v_target <> v_rx.prescriber_provider_id and v_provider.type <> 'pharmacy' then
    raise exception 'renewals go to the prescriber or a pharmacy' using errcode = 'P0001';
  end if;

  perform private.grant_consent(auth.uid(), v_target, 'prescriptions');
  insert into public.renewal_requests (prescription_id, provider_id, patient_id, origin)
  values (p_prescription_id, v_target, auth.uid(), 'patient')
  returning id into v_id;

  perform private.log_audit('renewal.requested', 'prescriptions', p_prescription_id, auth.uid(), jsonb_build_object('provider_id', v_target));
  perform private.notify(auth.uid(), 'renewal_requested',
    jsonb_build_object('provider_id', v_target, 'provider_name', v_provider.name, 'medication_name', v_rx.medication_name));
  perform private.notify_members(v_target, 'portal_renewal_requested',
    jsonb_build_object('provider_id', v_target, 'provider_name', v_provider.name, 'medication_name', v_rx.medication_name));
  return v_id;
end;
$$;

create or replace function public.place_medication_order(
  p_prescription_id uuid,
  p_pharmacy_id uuid,
  p_fulfilment text,
  p_delivery_address text default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rx public.prescriptions := private.owned_prescription(p_prescription_id);
  v_pharmacy public.providers;
  v_id uuid;
begin
  if v_rx.source <> 'partner_confirmed' or not v_rx.is_active then
    raise exception 'only active, confirmed prescriptions can be ordered' using errcode = 'P0001';
  end if;
  select * into v_pharmacy from public.providers where id = p_pharmacy_id and type = 'pharmacy' and is_partner and is_active;
  if not found then
    raise exception 'this pharmacy does not use Health-y yet' using errcode = 'P0001';
  end if;
  if p_fulfilment not in ('pickup', 'delivery') then
    raise exception 'invalid fulfilment' using errcode = '22023';
  end if;
  if p_fulfilment = 'delivery' and not v_pharmacy.offers_delivery then
    raise exception 'this pharmacy does not deliver' using errcode = 'P0001';
  end if;
  if p_fulfilment = 'delivery' and coalesce(btrim(p_delivery_address), '') = '' then
    raise exception 'delivery address required' using errcode = '22023';
  end if;

  perform private.grant_consent(auth.uid(), p_pharmacy_id, 'prescriptions');
  insert into public.medication_orders (prescription_id, pharmacy_id, patient_id, fulfilment, delivery_address)
  values (p_prescription_id, p_pharmacy_id, auth.uid(), p_fulfilment,
          case when p_fulfilment = 'delivery' then btrim(p_delivery_address) end)
  returning id into v_id;

  perform private.log_audit('order.placed', 'medication_orders', v_id, auth.uid(), jsonb_build_object('pharmacy_id', p_pharmacy_id));
  perform private.notify_members(p_pharmacy_id, 'portal_order_placed',
    jsonb_build_object('provider_id', p_pharmacy_id, 'provider_name', v_pharmacy.name, 'medication_name', v_rx.medication_name));
  return v_id;
end;
$$;

create or replace function public.cancel_medication_order(p_order_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_order public.medication_orders;
begin
  select * into v_order from public.medication_orders where id = p_order_id and patient_id = auth.uid() for update;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  if v_order.status not in ('pending', 'accepted') then
    raise exception 'order is already %', v_order.status using errcode = 'P0001';
  end if;
  update public.medication_orders set status = 'cancelled', delivery_address = null, updated_at = now() where id = p_order_id;
  perform private.log_audit('order.cancelled', 'medication_orders', p_order_id, auth.uid());
end;
$$;

-- Turns automatic renewal alerts on or off for a clinic.
create or replace function public.set_renewal_alerts(p_provider_id uuid, p_enabled boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_enabled then
    perform private.grant_consent(auth.uid(), p_provider_id, 'renewal_alerts');
  else
    update public.consents set revoked_at = now()
    where patient_id = auth.uid() and provider_id = p_provider_id and scope = 'renewal_alerts' and revoked_at is null;
  end if;
end;
$$;

-- Withdraws everything a clinic was allowed to see; pending requests to it are cancelled.
create or replace function public.revoke_consents(p_provider_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.consents set revoked_at = now()
  where patient_id = auth.uid() and provider_id = p_provider_id and revoked_at is null;
  update public.prescription_confirmations set status = 'cancelled', responded_at = now()
  where patient_id = auth.uid() and provider_id = p_provider_id and status = 'pending';
  update public.renewal_requests set status = 'cancelled', responded_at = now()
  where patient_id = auth.uid() and provider_id = p_provider_id and status = 'pending';
  update public.medication_orders set status = 'cancelled', delivery_address = null, updated_at = now()
  where patient_id = auth.uid() and pharmacy_id = p_provider_id and status = 'pending';
  perform private.log_audit('consent.revoked', 'consents', null, auth.uid(), jsonb_build_object('provider_id', p_provider_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Clinic and pharmacy actions (portal)
-- ---------------------------------------------------------------------------
-- Requests the clinic can act on, with the prescription details the patient chose to share.
create or replace function public.portal_list_requests(p_provider_id uuid)
returns table (
  kind text,
  id uuid,
  status text,
  origin text,
  created_at timestamp with time zone,
  patient_email text,
  patient_name text,
  medication_name text,
  dosage text,
  unit text,
  dose_times time[],
  supply_end_date date,
  note text
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_provider_id);
  return query
    select 'confirmation'::text, c.id, c.status, null::text, c.created_at, pr.email, pr.full_name,
           rx.medication_name, rx.dosage, rx.unit, rx.dose_times, rx.supply_end_date, c.note
    from public.prescription_confirmations c
    join public.prescriptions rx on rx.id = c.prescription_id
    left join public.profiles pr on pr.id = c.patient_id
    where c.provider_id = p_provider_id and private.has_consent(c.patient_id, p_provider_id, 'prescriptions')
    union all
    select 'renewal'::text, r.id, r.status, r.origin, r.created_at, pr.email, pr.full_name,
           rx.medication_name, rx.dosage, rx.unit, rx.dose_times, rx.supply_end_date, r.note
    from public.renewal_requests r
    join public.prescriptions rx on rx.id = r.prescription_id
    left join public.profiles pr on pr.id = r.patient_id
    where r.provider_id = p_provider_id
      and (private.has_consent(r.patient_id, p_provider_id, 'prescriptions') or private.has_consent(r.patient_id, p_provider_id, 'renewal_alerts'))
    order by 5 desc
    limit 200;
end;
$$;

create or replace function public.portal_respond_confirmation(
  p_confirmation_id uuid,
  p_confirm boolean,
  p_note text default null,
  p_quantity text default null,
  p_supply_end_date date default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_request public.prescription_confirmations;
  v_rx public.prescriptions;
  v_provider_name text;
begin
  select * into v_request from public.prescription_confirmations where id = p_confirmation_id for update;
  if not found then
    raise exception 'request not found' using errcode = 'P0002';
  end if;
  perform private.require_member(v_request.provider_id);
  if v_request.status <> 'pending' then
    raise exception 'request is already %', v_request.status using errcode = 'P0001';
  end if;
  if not private.has_consent(v_request.patient_id, v_request.provider_id, 'prescriptions') then
    raise exception 'the patient withdrew consent' using errcode = '42501';
  end if;

  update public.prescription_confirmations
  set status = case when p_confirm then 'confirmed' else 'rejected' end,
      note = nullif(btrim(p_note), ''), responded_at = now(), responded_by = auth.uid()
  where id = p_confirmation_id;

  if p_confirm then
    update public.prescriptions
    set source = 'partner_confirmed', prescriber_provider_id = v_request.provider_id,
        confirmed_by = auth.uid(), confirmed_at = now(),
        quantity = coalesce(nullif(btrim(p_quantity), ''), quantity),
        supply_end_date = coalesce(p_supply_end_date, supply_end_date), updated_at = now()
    where id = v_request.prescription_id
    returning * into v_rx;
  else
    select * into v_rx from public.prescriptions where id = v_request.prescription_id;
  end if;

  select name into v_provider_name from public.providers where id = v_request.provider_id;
  perform private.log_audit(case when p_confirm then 'prescription.confirmed' else 'prescription.confirmation_rejected' end,
                            'prescriptions', v_request.prescription_id, v_request.patient_id,
                            jsonb_build_object('provider_id', v_request.provider_id));
  perform private.notify(v_request.patient_id, case when p_confirm then 'confirmation_approved' else 'confirmation_rejected' end,
    jsonb_build_object('provider_id', v_request.provider_id, 'provider_name', v_provider_name, 'medication_name', v_rx.medication_name));
end;
$$;

-- renew (with the new supply end date) · appointment_needed · decline
create or replace function public.portal_respond_renewal(
  p_renewal_id uuid,
  p_action text,
  p_note text default null,
  p_new_supply_end_date date default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_request public.renewal_requests;
  v_rx public.prescriptions;
  v_status text;
  v_provider_name text;
begin
  select * into v_request from public.renewal_requests where id = p_renewal_id for update;
  if not found then
    raise exception 'request not found' using errcode = 'P0002';
  end if;
  perform private.require_member(v_request.provider_id);
  if v_request.status <> 'pending' then
    raise exception 'request is already %', v_request.status using errcode = 'P0001';
  end if;

  v_status := case p_action when 'renew' then 'renewed' when 'appointment_needed' then 'appointment_needed' when 'decline' then 'declined' end;
  if v_status is null then
    raise exception 'invalid action' using errcode = '22023';
  end if;
  if v_status = 'renewed' and (p_new_supply_end_date is null or p_new_supply_end_date <= (now() at time zone 'America/Montreal')::date) then
    raise exception 'a future supply end date is required' using errcode = '22023';
  end if;

  update public.renewal_requests
  set status = v_status, note = nullif(btrim(p_note), ''), new_supply_end_date = p_new_supply_end_date,
      responded_at = now(), responded_by = auth.uid()
  where id = p_renewal_id;

  if v_status = 'renewed' then
    update public.prescriptions
    set supply_end_date = p_new_supply_end_date,
        end_date = case when end_date is not null and end_date < p_new_supply_end_date then p_new_supply_end_date else end_date end,
        is_active = true, updated_at = now()
    where id = v_request.prescription_id
    returning * into v_rx;
  else
    select * into v_rx from public.prescriptions where id = v_request.prescription_id;
  end if;

  select name into v_provider_name from public.providers where id = v_request.provider_id;
  perform private.log_audit('renewal.' || v_status, 'prescriptions', v_request.prescription_id, v_request.patient_id,
                            jsonb_build_object('provider_id', v_request.provider_id));
  perform private.notify(v_request.patient_id, 'renewal_' || v_status,
    jsonb_build_object('provider_id', v_request.provider_id, 'provider_name', v_provider_name, 'medication_name', v_rx.medication_name));
end;
$$;

create or replace function public.portal_list_orders(p_pharmacy_id uuid)
returns table (
  id uuid,
  status text,
  fulfilment text,
  delivery_address text,
  note text,
  created_at timestamp with time zone,
  patient_email text,
  patient_name text,
  medication_name text,
  dosage text,
  unit text,
  quantity text
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.require_member(p_pharmacy_id);
  return query
    select o.id, o.status, o.fulfilment, o.delivery_address, o.note, o.created_at, pr.email, pr.full_name,
           rx.medication_name, rx.dosage, rx.unit, rx.quantity
    from public.medication_orders o
    join public.prescriptions rx on rx.id = o.prescription_id
    left join public.profiles pr on pr.id = o.patient_id
    where o.pharmacy_id = p_pharmacy_id and private.has_consent(o.patient_id, p_pharmacy_id, 'prescriptions')
    order by o.created_at desc
    limit 200;
end;
$$;

-- accept / reject (pending) · ready (accepted, pickup) · out_for_delivery (accepted, delivery) · complete
create or replace function public.portal_update_order(p_order_id uuid, p_action text, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_order public.medication_orders;
  v_next text;
  v_pharmacy_name text;
  v_medication text;
begin
  select * into v_order from public.medication_orders where id = p_order_id for update;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  perform private.require_member(v_order.pharmacy_id);

  v_next := case
    when v_order.status = 'pending' and p_action = 'accept' then 'accepted'
    when v_order.status = 'pending' and p_action = 'reject' then 'rejected'
    when v_order.status = 'accepted' and p_action = 'ready' and v_order.fulfilment = 'pickup' then 'ready_for_pickup'
    when v_order.status = 'accepted' and p_action = 'out_for_delivery' and v_order.fulfilment = 'delivery' then 'out_for_delivery'
    when v_order.status in ('ready_for_pickup', 'out_for_delivery') and p_action = 'complete' then 'completed'
  end;
  if v_next is null then
    raise exception 'cannot % an order that is % (%)', p_action, v_order.status, v_order.fulfilment using errcode = 'P0001';
  end if;

  update public.medication_orders
  set status = v_next, note = coalesce(nullif(btrim(p_note), ''), note), updated_at = now(),
      delivery_address = case when v_next in ('completed', 'rejected') then null else delivery_address end
  where id = p_order_id;

  select p.name into v_pharmacy_name from public.providers p where p.id = v_order.pharmacy_id;
  select rx.medication_name into v_medication from public.prescriptions rx where rx.id = v_order.prescription_id;
  perform private.log_audit('order.' || v_next, 'medication_orders', p_order_id, v_order.patient_id);
  perform private.notify(v_order.patient_id, 'order_' || v_next,
    jsonb_build_object('order_id', p_order_id, 'provider_id', v_order.pharmacy_id, 'provider_name', v_pharmacy_name, 'medication_name', v_medication));
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Running low: alert the patient and, with consent, ask the prescriber to renew
-- ---------------------------------------------------------------------------
create or replace function private.run_supply_alerts(p_now timestamp with time zone default now())
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_today date := (p_now at time zone 'America/Montreal')::date;
  v_request record;
begin
  insert into public.notifications (user_id, kind, data, dedupe_key)
  select p.user_id, 'supply_low',
         jsonb_build_object('prescription_id', p.id, 'medication_name', p.medication_name, 'supply_end_date', p.supply_end_date),
         'supply_low:' || p.id || ':' || p.supply_end_date
  from public.prescriptions p
  where p.is_active and p.supply_end_date between v_today and v_today + 7
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_count = row_count;

  -- One pending request per prescription at most (the unique index makes repeats a no-op).
  for v_request in
    insert into public.renewal_requests (prescription_id, provider_id, patient_id, origin)
    select p.id, p.prescriber_provider_id, p.user_id, 'automatic'
    from public.prescriptions p
    join public.providers pr on pr.id = p.prescriber_provider_id and pr.is_partner
    where p.is_active and p.source = 'partner_confirmed'
      and p.supply_end_date between v_today and v_today + 7
      and private.has_consent(p.user_id, p.prescriber_provider_id, 'renewal_alerts')
    on conflict (prescription_id) where status = 'pending' do nothing
    returning prescription_id, provider_id
  loop
    perform private.notify_members(v_request.provider_id, 'portal_renewal_requested',
      jsonb_build_object('provider_id', v_request.provider_id,
                         'provider_name', (select name from public.providers where id = v_request.provider_id),
                         'medication_name', (select medication_name from public.prescriptions where id = v_request.prescription_id)));
  end loop;

  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Permissions, data export
-- ---------------------------------------------------------------------------
revoke execute on function public.request_prescription_confirmation(uuid, uuid) from public, anon;
revoke execute on function public.request_renewal(uuid, uuid) from public, anon;
revoke execute on function public.place_medication_order(uuid, uuid, text, text) from public, anon;
revoke execute on function public.cancel_medication_order(uuid) from public, anon;
revoke execute on function public.set_renewal_alerts(uuid, boolean) from public, anon;
revoke execute on function public.revoke_consents(uuid) from public, anon;
revoke execute on function public.portal_list_requests(uuid) from public, anon;
revoke execute on function public.portal_respond_confirmation(uuid, boolean, text, text, date) from public, anon;
revoke execute on function public.portal_respond_renewal(uuid, text, text, date) from public, anon;
revoke execute on function public.portal_list_orders(uuid) from public, anon;
revoke execute on function public.portal_update_order(uuid, text, text) from public, anon;
grant execute on function
  public.request_prescription_confirmation(uuid, uuid),
  public.request_renewal(uuid, uuid),
  public.place_medication_order(uuid, uuid, text, text),
  public.cancel_medication_order(uuid),
  public.set_renewal_alerts(uuid, boolean),
  public.revoke_consents(uuid),
  public.portal_list_requests(uuid),
  public.portal_respond_confirmation(uuid, boolean, text, text, date),
  public.portal_respond_renewal(uuid, text, text, date),
  public.portal_list_orders(uuid),
  public.portal_update_order(uuid, text, text)
to authenticated;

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
    'consents', coalesce((select jsonb_agg(to_jsonb(c) order by c.granted_at) from public.consents c where c.patient_id = auth.uid()), '[]'::jsonb),
    'prescription_confirmations', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.prescription_confirmations c where c.patient_id = auth.uid()), '[]'::jsonb),
    'renewal_requests', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from public.renewal_requests r where r.patient_id = auth.uid()), '[]'::jsonb),
    'medication_orders', coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at) from public.medication_orders o where o.patient_id = auth.uid()), '[]'::jsonb),
    'partner_claims', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.partner_claims c where c.user_id = auth.uid()), '[]'::jsonb),
    'listing_reports', coalesce((select jsonb_agg(jsonb_build_object('provider_id', r.provider_id, 'kind', r.kind, 'message', r.message, 'status', r.status, 'created_at', r.created_at) order by r.created_at) from public.listing_reports r where r.reporter_id = auth.uid()), '[]'::jsonb),
    'audit_log', coalesce((select jsonb_agg(to_jsonb(a) order by a.occurred_at) from public.audit_log a where a.subject_user_id = auth.uid() or a.actor_id = auth.uid()), '[]'::jsonb)
  );
$$;

-- Close every private function to everyone except explicit grants (see 003).
revoke execute on all functions in schema private from public;
