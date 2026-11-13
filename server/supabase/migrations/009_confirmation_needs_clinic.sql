-- 009: A prescription confirmation needs the clinic that made it.
--
-- Deleting a listing (the demo directory, or a listing that turns out to be fake) used to leave
-- the prescriptions it confirmed marked `partner_confirmed`, with no clinic behind them, so they
-- could still be ordered from a pharmacy. Now they go back to `self_entered`: reminders keep
-- working, but renewals and orders through Health-y need a new confirmation.
--
-- A real clinic that leaves the platform should be deactivated instead (is_active = false,
-- is_partner = false): that keeps the confirmations it made while it was a partner.

create or replace function private.unconfirm_without_clinic()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Also runs for the `on delete set null` update made when the clinic's listing is deleted.
  if new.source = 'partner_confirmed' and new.prescriber_provider_id is null then
    new.source := 'self_entered';
    new.confirmed_by := null;
    new.confirmed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists prescriptions_unconfirm_without_clinic on public.prescriptions;
create trigger prescriptions_unconfirm_without_clinic
  before insert or update on public.prescriptions
  for each row execute function private.unconfirm_without_clinic();

-- Prescriptions whose clinic was already deleted.
update public.prescriptions
set source = 'self_entered', confirmed_by = null, confirmed_at = null
where source = 'partner_confirmed' and prescriber_provider_id is null;

alter table public.prescriptions drop constraint if exists prescriptions_confirmed_has_clinic;
alter table public.prescriptions add constraint prescriptions_confirmed_has_clinic
  check (source <> 'partner_confirmed' or prescriber_provider_id is not null);

revoke execute on all functions in schema private from public;
