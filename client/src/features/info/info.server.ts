import type { SupabaseClient } from '@supabase/supabase-js'
import type { Locale } from '@/i18n/config'
import { normalize } from '@/features/directory/match'

export type TopicSummary = { slug: string; title: string; summary: string; specialty_codes: string[] }

export type Topic = TopicSummary & {
  body: string
  when_to_consult: string | null
  red_flags: string[]
  sources: string[]
  source: string
  reviewed_at: string | null
}

export type MedicationSummary = { slug: string; name: string; description: string | null }

export type Medication = MedicationSummary & {
  common_uses: string[]
  side_effects: string[]
  interactions: string[]
  din: string | null
  ramq_covered: boolean | null
  source: string
}

type MedicationRow = {
  slug: string
  name: string
  name_fr: string | null
  description: string | null
  description_fr: string | null
  common_uses: string[] | null
  common_uses_fr: string[] | null
  side_effects: string[] | null
  side_effects_fr: string[] | null
  interactions: string[] | null
  interactions_fr: string[] | null
  din: string | null
  ramq_covered: boolean | null
  source: string
}

/** Picks the French columns in French when they're filled in, the original (English) ones otherwise. */
function localizeMedication(row: MedicationRow, locale: Locale): Medication {
  const fr = locale === 'fr'
  return {
    slug: row.slug,
    name: (fr && row.name_fr) || row.name,
    description: (fr && row.description_fr) || row.description,
    common_uses: (fr && row.common_uses_fr) || row.common_uses || [],
    side_effects: (fr && row.side_effects_fr) || row.side_effects || [],
    interactions: (fr && row.interactions_fr) || row.interactions || [],
    din: row.din,
    ramq_covered: row.ramq_covered,
    source: row.source,
  }
}

export async function listTopics(supabase: SupabaseClient, locale: Locale): Promise<TopicSummary[]> {
  const { data, error } = await supabase
    .from('health_topics')
    .select('slug, title, summary, specialty_codes')
    .eq('locale', locale)
    .order('title')
  if (error) throw error
  return data as TopicSummary[]
}

export async function getTopic(supabase: SupabaseClient, slug: string, locale: Locale): Promise<Topic | null> {
  const { data, error } = await supabase.from('health_topics').select('*').eq('slug', slug).eq('locale', locale).maybeSingle()
  if (error) throw error
  return (data as Topic | null) ?? null
}

export async function listMedications(supabase: SupabaseClient, locale: Locale): Promise<MedicationSummary[]> {
  const { data, error } = await supabase.from('medications').select('*').order('name')
  if (error) throw error
  return (data as MedicationRow[])
    .map((row) => localizeMedication(row, locale))
    .sort((a, b) => a.name.localeCompare(b.name, locale))
    .map(({ slug, name, description }) => ({ slug, name, description }))
}

export async function getMedication(supabase: SupabaseClient, slug: string, locale: Locale): Promise<Medication | null> {
  const { data, error } = await supabase.from('medications').select('*').eq('slug', slug).maybeSingle()
  if (error) throw error
  return data ? localizeMedication(data as MedicationRow, locale) : null
}

/** Small, accent-insensitive filter for the hub's search box. */
export function filterByQuery<T extends { title?: string; name?: string; summary?: string; description?: string | null }>(
  items: T[],
  query: string | undefined,
): T[] {
  const words = normalize(query ?? '').split(' ').filter((w) => w.length >= 2)
  if (!words.length) return items
  return items.filter((item) => {
    const haystack = normalize([item.title, item.name, item.summary, item.description].filter(Boolean).join(' '))
    return words.every((word) => haystack.includes(word))
  })
}
