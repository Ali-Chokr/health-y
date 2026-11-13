import type { SupabaseClient } from '@supabase/supabase-js'
import {
  PAGE_SIZE,
  coverageCodes,
  postalAreaOf,
  type Borough,
  type ProviderDetail,
  type ReportKind,
  type SearchFilters,
  type SearchResult,
  type Specialty,
} from './directory'
import { bestSpecialty, normalize } from './match'

// Reference data changes rarely: keep it in memory for a few minutes.
const REFERENCE_TTL_MS = 5 * 60_000
let specialtiesCache: { at: number; value: Specialty[] } | null = null
let boroughsCache: { at: number; value: Borough[] } | null = null

export function clearReferenceCache() {
  specialtiesCache = null
  boroughsCache = null
}

export async function listSpecialties(supabase: SupabaseClient): Promise<Specialty[]> {
  if (specialtiesCache && Date.now() - specialtiesCache.at < REFERENCE_TTL_MS) return specialtiesCache.value
  const { data, error } = await supabase.from('specialties').select('*').order('name_fr')
  if (error) throw error
  specialtiesCache = { at: Date.now(), value: data as Specialty[] }
  return specialtiesCache.value
}

export async function listBoroughs(supabase: SupabaseClient): Promise<Borough[]> {
  if (boroughsCache && Date.now() - boroughsCache.at < REFERENCE_TTL_MS) return boroughsCache.value
  const { data, error } = await supabase.from('boroughs').select('code, name, latitude, longitude').order('name')
  if (error) throw error
  boroughsCache = { at: Date.now(), value: data as Borough[] }
  return boroughsCache.value
}

export type ResolvedLocation =
  | { status: 'none' }
  /** `label` is null for the visitor's own position. */
  | { status: 'found'; lat: number; lng: number; label: string | null }
  | { status: 'unknown'; input: string }

/** GPS position first, then a postal code, then a borough name. */
export async function resolveLocation(
  supabase: SupabaseClient,
  filters: Pick<SearchFilters, 'lat' | 'lng' | 'near'>,
  boroughs: Borough[],
): Promise<ResolvedLocation> {
  if (filters.lat !== undefined && filters.lng !== undefined) {
    return { status: 'found', lat: filters.lat, lng: filters.lng, label: null }
  }
  if (!filters.near) return { status: 'none' }

  const fsa = postalAreaOf(filters.near)
  if (fsa) {
    const { data } = await supabase.from('postal_areas').select('latitude, longitude').eq('fsa', fsa).maybeSingle()
    return data
      ? { status: 'found', lat: data.latitude, lng: data.longitude, label: filters.near.toUpperCase() }
      : { status: 'unknown', input: filters.near }
  }

  const wanted = normalize(filters.near)
  const borough =
    boroughs.find((b) => normalize(b.name) === wanted || b.code === wanted.replaceAll(' ', '-')) ??
    (wanted.length >= 3 ? boroughs.find((b) => normalize(b.name).includes(wanted)) : undefined)
  return borough
    ? { status: 'found', lat: borough.latitude, lng: borough.longitude, label: borough.name }
    : { status: 'unknown', input: filters.near }
}

/**
 * What to search for: the chosen type of care, or the one the keyword refers to
 * ("physio" → physiotherapy). Keywords that aren't a type of care search clinic names.
 */
export function interpretQuery(filters: Pick<SearchFilters, 'service' | 'q'>, specialties: Specialty[]) {
  const known = new Set(specialties.map((s) => s.code))
  const service = filters.service && known.has(filters.service) ? filters.service : undefined
  if (service || !filters.q) return { service, name: undefined, fromKeyword: false }
  const matched = bestSpecialty(filters.q, specialties)
  return matched ? { service: matched, name: undefined, fromKeyword: true } : { service: undefined, name: filters.q, fromKeyword: false }
}

export async function searchProviders(
  supabase: SupabaseClient,
  filters: SearchFilters,
  location: ResolvedLocation,
  query: { service?: string; name?: string },
): Promise<{ results: SearchResult[]; total: number }> {
  const located = location.status === 'found'
  const { data, error } = await supabase.rpc('search_providers', {
    p_lat: located ? location.lat : null,
    p_lng: located ? location.lng : null,
    p_radius_km: filters.radius,
    p_specialty: query.service ?? null,
    p_network: filters.network ?? null,
    p_coverage: coverageCodes(filters.cost) ?? null,
    p_language: filters.lang ?? null,
    p_wheelchair: filters.wheelchair,
    p_open_now: filters.open,
    p_accepting: filters.accepting,
    p_bookable: filters.bookable,
    p_name: query.name ?? null,
    p_limit: PAGE_SIZE,
    p_offset: (filters.page - 1) * PAGE_SIZE,
  })
  if (error) throw error
  const results = (data ?? []) as SearchResult[]
  return { results, total: results.length ? Number(results[0]!.total_count) : 0 }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getProviderDetail(supabase: SupabaseClient, id: string): Promise<ProviderDetail | null> {
  if (!UUID.test(id)) return null
  const { data, error } = await supabase.rpc('get_provider', { p_id: id })
  if (error) throw error
  return (data as ProviderDetail | null) ?? null
}

export async function submitListingReport(supabase: SupabaseClient, providerId: string, kind: ReportKind, message?: string) {
  const { error } = await supabase.rpc('submit_listing_report', {
    p_provider_id: providerId,
    p_kind: kind,
    p_message: message?.slice(0, 1000) ?? null,
  })
  if (error) throw error
}
