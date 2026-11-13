-- 003: Care Finder — a public directory of health services, searchable by anyone.
--
-- Reads are open to visitors (anon). Nobody edits the directory through the API:
-- imports run as the database owner, partners will edit through server functions (004+),
-- and visitors can only *report* mistakes, which admins review.

-- ---------------------------------------------------------------------------
-- 0. Private schema: reachable, but every function closed unless granted
-- ---------------------------------------------------------------------------
-- Policies and invoker functions run as the API role, so the API roles need to *reach*
-- the private schema for the few helpers they use. The schema stays out of Supabase's
-- exposed API schemas.
-- Postgres lets everyone (PUBLIC) execute new functions, and a per-schema default can't
-- change that, so EVERY migration ends with:
--   revoke execute on all functions in schema private from public;
-- Helpers the API roles need get an explicit grant (that revoke doesn't remove it).
-- tests/foundation.test.ts fails if a private function is callable without being allowed.
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Roles
-- ---------------------------------------------------------------------------
create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin')),
  granted_at timestamp with time zone not null default now(),
  primary key (user_id, role)
);

alter table public.user_roles enable row level security;
revoke insert, update, delete, truncate on public.user_roles from anon, authenticated;

drop policy if exists "Users can see their own roles" on public.user_roles;
create policy "Users can see their own roles"
  on public.user_roles for select to authenticated
  using ((select auth.uid()) = user_id);

-- Grant an admin role with SQL, e.g.:
--   insert into public.user_roles (user_id, role)
--   select id, 'admin' from auth.users where email = 'you@example.com';
create or replace function private.has_role(p_role text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = p_role);
$$;
grant execute on function private.has_role(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Reference data tables (filled by 004_reference_data.sql)
-- ---------------------------------------------------------------------------
create table if not exists public.specialties (
  code text primary key,
  kind text not null check (kind in ('profession', 'service')),
  name_fr text not null,
  name_en text not null,
  description_fr text not null,
  description_en text not null,
  -- Lowercase, accent-free search words in both languages.
  synonyms text[] not null default '{}',
  -- Usually needs a doctor's referral or requisition.
  requires_referral boolean not null default false,
  -- Shown as a shortcut on the home page when set (1 = first).
  popular_rank integer
);

create table if not exists public.boroughs (
  code text primary key,
  name text not null,
  latitude double precision not null,
  longitude double precision not null
);

-- First three characters of a postal code (forward sortation area) with an approximate centre.
-- Lets people search "near H2T" without calling an outside geocoding service.
create table if not exists public.postal_areas (
  fsa text primary key check (fsa ~ '^[A-Z][0-9][A-Z]$'),
  borough_code text references public.boroughs(code),
  latitude double precision not null,
  longitude double precision not null
);

-- ---------------------------------------------------------------------------
-- 3. The directory
-- ---------------------------------------------------------------------------
create table if not exists public.providers (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('clinic', 'gmf', 'clsc', 'hospital', 'lab', 'imaging', 'pharmacy', 'urgent_care')),
  name text not null,
  network text not null check (network in ('public', 'private')),
  address text not null,
  city text not null default 'Montréal',
  postal_code text,
  borough_code text references public.boroughs(code),
  region_code text not null default '06',
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  phone text,
  email text,
  website text,
  booking_url text,
  languages text[] not null default '{fr}',
  wheelchair_accessible boolean,
  description_fr text,
  description_en text,
  -- Partner = the clinic manages its own listing (see the partner portal).
  is_partner boolean not null default false,
  booking_enabled boolean not null default false,
  offers_delivery boolean not null default false,
  -- Checked against the official professional register.
  registry_verified boolean not null default false,
  last_verified_at timestamp with time zone,
  source text not null default 'manual' check (source in ('synthetic', 'donnees_quebec', 'ramq', 'manual', 'partner')),
  source_id text,
  is_active boolean not null default true,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  unique (source, source_id)
);

create index if not exists providers_latitude_idx on public.providers (latitude);
create index if not exists providers_longitude_idx on public.providers (longitude);
create index if not exists providers_type_idx on public.providers (type);

create table if not exists public.provider_services (
  provider_id uuid not null references public.providers(id) on delete cascade,
  specialty_code text not null references public.specialties(code),
  -- ramq: covered with the health card · public_network: free in the public network (hospital, CLSC)
  -- private_insured: paid, usually reimbursed by private insurance · private_paid: paid
  coverage text not null check (coverage in ('ramq', 'public_network', 'private_insured', 'private_paid')),
  -- Only partners say whether they take new patients; null = unknown.
  accepting_new_patients boolean,
  -- Published by partners only. Never guessed.
  price_from_cents integer check (price_from_cents >= 0),
  wait_days integer check (wait_days >= 0),
  primary key (provider_id, specialty_code)
);

create index if not exists provider_services_specialty_idx on public.provider_services (specialty_code);

create table if not exists public.opening_hours (
  provider_id uuid not null references public.providers(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  opens time not null,
  closes time not null, -- '24:00' means until midnight
  primary key (provider_id, weekday, opens),
  check (closes > opens)
);

-- Everyone can read the directory; nobody writes to it through the API.
alter table public.specialties enable row level security;
alter table public.boroughs enable row level security;
alter table public.postal_areas enable row level security;
alter table public.providers enable row level security;
alter table public.provider_services enable row level security;
alter table public.opening_hours enable row level security;

revoke insert, update, delete, truncate on
  public.specialties, public.boroughs, public.postal_areas,
  public.providers, public.provider_services, public.opening_hours
from anon, authenticated;

drop policy if exists "Anyone can read specialties" on public.specialties;
create policy "Anyone can read specialties" on public.specialties for select using (true);
drop policy if exists "Anyone can read boroughs" on public.boroughs;
create policy "Anyone can read boroughs" on public.boroughs for select using (true);
drop policy if exists "Anyone can read postal areas" on public.postal_areas;
create policy "Anyone can read postal areas" on public.postal_areas for select using (true);
drop policy if exists "Anyone can read active providers" on public.providers;
create policy "Anyone can read active providers" on public.providers for select using (is_active);
drop policy if exists "Anyone can read provider services" on public.provider_services;
create policy "Anyone can read provider services" on public.provider_services for select using (true);
drop policy if exists "Anyone can read opening hours" on public.opening_hours;
create policy "Anyone can read opening hours" on public.opening_hours for select using (true);

-- ---------------------------------------------------------------------------
-- 4. Search
-- ---------------------------------------------------------------------------
-- Great-circle distance. Fine at city scale; PostGIS can replace it province-wide.
create or replace function private.distance_km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision
language sql immutable
set search_path = ''
as $$
  select 2 * 6371 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ));
$$;

-- Lowercase without French accents, for accent-insensitive name search.
create or replace function private.fold(p_text text)
returns text
language sql immutable
set search_path = ''
as $$
  select translate(lower(p_text), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿœ', 'aaaaaaceeeeiiiinooooouuuuyyo');
$$;

-- Open at `p_now`, in Montréal time.
create or replace function private.is_open(p_provider_id uuid, p_now timestamp with time zone)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select 1 from public.opening_hours h
    where h.provider_id = p_provider_id
      and h.weekday = extract(dow from (p_now at time zone 'America/Montreal'))::int
      and (p_now at time zone 'America/Montreal')::time >= h.opens
      and (p_now at time zone 'America/Montreal')::time < h.closes
  );
$$;

grant execute on function private.distance_km(double precision, double precision, double precision, double precision) to anon, authenticated;
grant execute on function private.fold(text) to anon, authenticated;
grant execute on function private.is_open(uuid, timestamp with time zone) to anon, authenticated;

create or replace function public.search_providers(
  p_lat double precision default null,
  p_lng double precision default null,
  p_radius_km double precision default 10,
  p_specialty text default null,
  p_type text default null,
  p_network text default null,
  p_coverage text[] default null,
  p_language text default null,
  p_wheelchair boolean default false,
  p_open_now boolean default false,
  p_accepting boolean default false,
  p_bookable boolean default false,
  p_name text default null,
  p_limit integer default 20,
  p_offset integer default 0,
  p_now timestamp with time zone default now()
)
returns table (
  id uuid,
  name text,
  type text,
  network text,
  address text,
  postal_code text,
  borough_code text,
  latitude double precision,
  longitude double precision,
  phone text,
  website text,
  booking_url text,
  languages text[],
  wheelchair_accessible boolean,
  is_partner boolean,
  booking_enabled boolean,
  registry_verified boolean,
  last_verified_at timestamp with time zone,
  source text,
  distance_km double precision,
  open_now boolean,
  coverage text,
  accepting_new_patients boolean,
  specialty_codes text[],
  total_count bigint
)
language sql stable
set search_path = ''
as $$
  with params as (
    select least(greatest(coalesce(p_radius_km, 10), 0.5), 50) as radius,
           p_lat is not null and p_lng is not null as located
  ),
  candidates as (
    select pr.*,
           case when params.located then private.distance_km(p_lat, p_lng, pr.latitude, pr.longitude) end as dist
    from public.providers pr, params
    where pr.is_active
      -- Cheap bounding box first (uses the latitude/longitude indexes), exact distance below.
      and (not params.located or (
            pr.latitude between p_lat - params.radius / 111.32 and p_lat + params.radius / 111.32
        and pr.longitude between p_lng - params.radius / (111.32 * cos(radians(p_lat)))
                             and p_lng + params.radius / (111.32 * cos(radians(p_lat)))))
      and (p_type is null or pr.type = p_type)
      and (p_network is null or pr.network = p_network)
      and (p_language is null or p_language = any (pr.languages))
      and (not coalesce(p_wheelchair, false) or pr.wheelchair_accessible is true)
      and (not coalesce(p_bookable, false) or (pr.is_partner and pr.booking_enabled))
      and (p_name is null or private.fold(pr.name) like '%' || private.fold(p_name) || '%')
      and exists (
        select 1 from public.provider_services s
        where s.provider_id = pr.id
          and (p_specialty is null or s.specialty_code = p_specialty)
          and (p_coverage is null or s.coverage = any (p_coverage))
          and (not coalesce(p_accepting, false) or s.accepting_new_patients is true)
      )
  ),
  within_radius as (
    select c.*, private.is_open(c.id, p_now) as is_open
    from candidates c, params
    where not params.located or c.dist <= params.radius
  )
  select w.id, w.name, w.type, w.network, w.address, w.postal_code, w.borough_code,
         w.latitude, w.longitude, w.phone, w.website, w.booking_url, w.languages,
         w.wheelchair_accessible, w.is_partner, w.booking_enabled, w.registry_verified,
         w.last_verified_at, w.source, w.dist, w.is_open,
         s.coverage, s.accepting_new_patients,
         (select array_agg(ps.specialty_code order by ps.specialty_code) from public.provider_services ps where ps.provider_id = w.id),
         count(*) over ()
  from within_radius w
  left join public.provider_services s on s.provider_id = w.id and s.specialty_code = p_specialty
  where not coalesce(p_open_now, false) or w.is_open
  order by w.dist asc nulls last, w.name
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- Everything the provider page needs, in one call. Null when the provider doesn't exist.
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
               'requires_referral', sp.requires_referral, 'coverage', s.coverage,
               'accepting_new_patients', s.accepting_new_patients,
               'price_from_cents', s.price_from_cents, 'wait_days', s.wait_days)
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

-- ---------------------------------------------------------------------------
-- 5. "Report a mistake" and the admin review queue
-- ---------------------------------------------------------------------------
create table if not exists public.listing_reports (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers(id) on delete cascade,
  reporter_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('closed', 'wrong_phone', 'wrong_address', 'wrong_hours', 'wrong_services', 'other')),
  message text check (char_length(message) <= 1000),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamp with time zone not null default now(),
  resolved_at timestamp with time zone,
  resolved_by uuid,
  resolution_note text
);

create index if not exists listing_reports_status_idx on public.listing_reports (status, created_at);

alter table public.listing_reports enable row level security;
revoke insert, update, delete, truncate on public.listing_reports from anon, authenticated;
revoke select on public.listing_reports from anon;

drop policy if exists "Admins can read reports" on public.listing_reports;
create policy "Admins can read reports"
  on public.listing_reports for select to authenticated
  using (private.has_role('admin'));

-- Anyone (signed in or not) can report a mistake. The app adds a per-visitor rate limit;
-- signed-in reporters are also capped here.
create or replace function public.submit_listing_report(p_provider_id uuid, p_kind text, p_message text default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_message text := nullif(btrim(p_message), '');
begin
  if p_kind is null or p_kind not in ('closed', 'wrong_phone', 'wrong_address', 'wrong_hours', 'wrong_services', 'other') then
    raise exception 'invalid report kind' using errcode = '22023';
  end if;
  if char_length(v_message) > 1000 then
    raise exception 'message too long' using errcode = '22001';
  end if;
  if not exists (select 1 from public.providers where id = p_provider_id and is_active) then
    raise exception 'provider not found' using errcode = 'P0002';
  end if;
  if auth.uid() is not null and (
    select count(*) from public.listing_reports
    where reporter_id = auth.uid() and created_at > now() - interval '1 hour'
  ) >= 10 then
    raise exception 'too many reports' using errcode = '54000';
  end if;

  insert into public.listing_reports (provider_id, reporter_id, kind, message)
  values (p_provider_id, auth.uid(), p_kind, v_message)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.submit_listing_report(uuid, text, text) from public;
grant execute on function public.submit_listing_report(uuid, text, text) to anon, authenticated;

create or replace function public.resolve_listing_report(p_report_id uuid, p_status text, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_report public.listing_reports;
begin
  if not private.has_role('admin') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('resolved', 'dismissed') then
    raise exception 'invalid status' using errcode = '22023';
  end if;

  select * into v_report from public.listing_reports where id = p_report_id for update;
  if not found then
    raise exception 'report not found' using errcode = 'P0002';
  end if;
  if v_report.status <> 'open' then
    raise exception 'report is already %', v_report.status using errcode = 'P0001';
  end if;

  update public.listing_reports
  set status = p_status, resolved_at = now(), resolved_by = auth.uid(), resolution_note = nullif(btrim(p_note), '')
  where id = p_report_id;

  perform private.log_audit('listing_report.' || p_status, 'listing_reports', p_report_id, null,
                            jsonb_build_object('provider_id', v_report.provider_id));
end;
$$;

revoke execute on function public.resolve_listing_report(uuid, text, text) from public, anon;
grant execute on function public.resolve_listing_report(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. What the header needs about the signed-in user (extended by later migrations)
-- ---------------------------------------------------------------------------
create or replace function public.get_my_account_summary()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'is_admin', exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin'),
    'portal_provider_count', 0,
    'unread_notifications', 0
  );
$$;

revoke execute on function public.get_my_account_summary() from public, anon;
grant execute on function public.get_my_account_summary() to authenticated;

-- Close every private function to everyone except explicit grants (see 003).
revoke execute on all functions in schema private from public;
