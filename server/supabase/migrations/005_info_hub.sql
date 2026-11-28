-- 005: Health information hub (public): medication pages and health topics.
-- Read by anyone; edited only by the database owner (imports, editorial work).

-- ---------------------------------------------------------------------------
-- 1. Medications: French content, URL slug, official identifiers
-- ---------------------------------------------------------------------------
-- The original columns (name, description, common_uses, side_effects, interactions) hold English.
alter table public.medications
  add column if not exists slug text,
  add column if not exists name_fr text,
  add column if not exists description_fr text,
  add column if not exists common_uses_fr text[],
  add column if not exists side_effects_fr text[],
  add column if not exists interactions_fr text[],
  -- Health Canada drug identification number, once imported from the Drug Product Database.
  add column if not exists din text,
  -- Listed by the RAMQ public drug plan; null = unknown.
  add column if not exists ramq_covered boolean,
  add column if not exists source text not null default 'manual',
  add column if not exists reviewed_at timestamp with time zone;

alter table public.medications drop constraint if exists medications_source_check;
alter table public.medications add constraint medications_source_check
  check (source in ('synthetic', 'health_canada', 'ramq', 'manual'));

create or replace function private.slugify(p_text text)
returns text
language sql immutable
set search_path = ''
as $$
  select btrim(regexp_replace(private.fold(p_text), '[^a-z0-9]+', '-', 'g'), '-');
$$;

update public.medications set slug = private.slugify(name) where slug is null;
create unique index if not exists medications_slug_key on public.medications (slug);

create or replace function private.set_medication_slug()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.slug is null then
    new.slug := private.slugify(new.name);
  end if;
  return new;
end;
$$;

drop trigger if exists medications_set_slug on public.medications;
create trigger medications_set_slug
  before insert on public.medications
  for each row execute function private.set_medication_slug();

revoke insert, update, delete, truncate on public.medications from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Health topics, one row per language
-- ---------------------------------------------------------------------------
create table if not exists public.health_topics (
  slug text not null,
  locale text not null check (locale in ('fr', 'en')),
  title text not null,
  summary text not null,
  -- Paragraphs separated by blank lines.
  body text not null,
  when_to_consult text,
  -- Signs that mean calling 911 or Info-Santé 811 instead of booking a visit.
  red_flags text[] not null default '{}',
  -- Kinds of care that can help (links to the Care Finder).
  specialty_codes text[] not null default '{}',
  sources text[] not null default '{}',
  source text not null default 'manual' check (source in ('synthetic', 'manual')),
  reviewed_at timestamp with time zone,
  primary key (slug, locale)
);

alter table public.health_topics enable row level security;
revoke insert, update, delete, truncate on public.health_topics from anon, authenticated;

drop policy if exists "Anyone can read health topics" on public.health_topics;
create policy "Anyone can read health topics" on public.health_topics for select using (true);

-- Close every private function to everyone except explicit grants (see 003).
revoke execute on all functions in schema private from public;
