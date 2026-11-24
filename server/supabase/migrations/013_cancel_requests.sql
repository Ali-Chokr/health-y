-- 013: patients can cancel a pending request, as they can cancel an order; and the daily job
-- sends at most one automatic renewal request per low-supply period.

-- ---------------------------------------------------------------------------
-- 1. Cancelling a pending confirmation or renewal request
-- ---------------------------------------------------------------------------
-- Only the patient who asked, and only while the clinic hasn't answered. The clinic isn't
-- notified (as with orders): the request just leaves its list. Consents stay as they are; the
-- patient withdraws them from the privacy page.
create or replace function public.cancel_confirmation_request(p_request_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_request public.prescription_confirmations;
begin
  select * into v_request from public.prescription_confirmations
  where id = p_request_id and patient_id = auth.uid() for update;
  if not found then
    raise exception 'request not found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'request is already %', v_request.status using errcode = 'P0001';
  end if;
  update public.prescription_confirmations set status = 'cancelled', responded_at = now() where id = p_request_id;
  perform private.log_audit('confirmation.cancelled', 'prescriptions', v_request.prescription_id, auth.uid(),
    jsonb_build_object('request_id', p_request_id));
end;
$$;

create or replace function public.cancel_renewal_request(p_request_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_request public.renewal_requests;
begin
  select * into v_request from public.renewal_requests
  where id = p_request_id and patient_id = auth.uid() for update;
  if not found then
    raise exception 'request not found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'request is already %', v_request.status using errcode = 'P0001';
  end if;
  update public.renewal_requests set status = 'cancelled', responded_at = now() where id = p_request_id;
  perform private.log_audit('renewal.cancelled', 'prescriptions', v_request.prescription_id, auth.uid(),
    jsonb_build_object('request_id', p_request_id));
end;
$$;

revoke execute on function public.cancel_confirmation_request(uuid) from public, anon;
revoke execute on function public.cancel_renewal_request(uuid) from public, anon;
grant execute on function public.cancel_confirmation_request(uuid), public.cancel_renewal_request(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. One automatic renewal request per low-supply period
-- ---------------------------------------------------------------------------
-- Same as in 008, except for the automatic requests. 008 sent one whenever none was pending, so
-- after the patient cancelled it, or the clinic declined it, a new one went out the next day,
-- every day until the supply ran out. Now none is sent if, since the current low-supply period
-- began (7 days before the supply ends), a request to the prescriber was cancelled, declined or
-- answered "appointment needed". A renewal that was granted doesn't count: it moves the supply
-- end date, and the next period with it.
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

  for v_request in
    insert into public.renewal_requests (prescription_id, provider_id, patient_id, origin)
    select p.id, p.prescriber_provider_id, p.user_id, 'automatic'
    from public.prescriptions p
    join public.providers pr on pr.id = p.prescriber_provider_id and pr.is_partner
    where p.is_active and p.source = 'partner_confirmed'
      and p.supply_end_date between v_today and v_today + 7
      and private.has_consent(p.user_id, p.prescriber_provider_id, 'renewal_alerts')
      and not exists (
        select 1 from public.renewal_requests r
        where r.prescription_id = p.id and r.provider_id = p.prescriber_provider_id
          and r.status in ('cancelled', 'declined', 'appointment_needed')
          and r.created_at >= ((p.supply_end_date - 7)::timestamp at time zone 'America/Montreal')
      )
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

revoke execute on all functions in schema private from public;
