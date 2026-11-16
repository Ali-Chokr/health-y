import type { Locale } from '@/i18n/config'

export const PROVIDER_TYPES = ['clinic', 'gmf', 'clsc', 'hospital', 'lab', 'imaging', 'pharmacy', 'urgent_care'] as const
export type ProviderType = (typeof PROVIDER_TYPES)[number]

export const COVERAGES = ['ramq', 'public_network', 'private_insured', 'private_paid'] as const
export type Coverage = (typeof COVERAGES)[number]

/** What people choose in the "Cost" filter, and the coverage codes behind each choice. */
export const COST_FILTERS = {
  covered: ['ramq', 'public_network'],
  insured: ['private_insured'],
  paid: ['private_paid'],
} as const satisfies Record<string, readonly Coverage[]>
export type CostFilter = keyof typeof COST_FILTERS

export const REPORT_KINDS = ['closed', 'wrong_phone', 'wrong_address', 'wrong_hours', 'wrong_services', 'other'] as const
export type ReportKind = (typeof REPORT_KINDS)[number]

export const RADII_KM = [1, 2, 5, 10, 20] as const
export const DEFAULT_RADIUS_KM = 5
export const PAGE_SIZE = 20

/** Languages people can filter on (shown with Intl.DisplayNames in the visitor's language). */
export const LANGUAGES = ['fr', 'en', 'es', 'ar', 'zh', 'it', 'pt', 'vi', 'ht', 'ru', 'fa', 'el', 'pa', 'ta', 'tl', 'ro', 'pl'] as const

export type Specialty = {
  code: string
  kind: 'profession' | 'service'
  name_fr: string
  name_en: string
  description_fr: string
  description_en: string
  synonyms: string[]
  requires_referral: boolean
  popular_rank: number | null
}

export type Borough = { code: string; name: string; latitude: number; longitude: number }

export type SearchFilters = {
  service?: string
  q?: string
  near?: string
  lat?: number
  lng?: number
  radius: number
  network?: 'public' | 'private'
  cost: CostFilter[]
  lang?: string
  open: boolean
  wheelchair: boolean
  accepting: boolean
  bookable: boolean
  page: number
}

export type SearchResult = {
  id: string
  name: string
  type: ProviderType
  network: 'public' | 'private'
  address: string
  postal_code: string | null
  borough_code: string | null
  latitude: number
  longitude: number
  phone: string | null
  website: string | null
  booking_url: string | null
  languages: string[]
  wheelchair_accessible: boolean | null
  is_partner: boolean
  booking_enabled: boolean
  registry_verified: boolean
  last_verified_at: string | null
  source: string
  distance_km: number | null
  open_now: boolean
  coverage: Coverage | null
  accepting_new_patients: boolean | null
  specialty_codes: string[]
  total_count: number
}

export type ProviderService = {
  code: string
  kind: Specialty['kind']
  name_fr: string
  name_en: string
  requires_referral: boolean
  coverage: Coverage
  accepting_new_patients: boolean | null
  price_from_cents: number | null
  wait_days: number | null
  /** What this place says about the service (partners write it in the portal). */
  description_fr: string | null
  description_en: string | null
  /** What this kind of care is, in general. */
  specialty_description_fr: string
  specialty_description_en: string
}

export type OpeningHours = { weekday: number; opens: string; closes: string }

export type ProviderDetail = {
  provider: Omit<SearchResult, 'distance_km' | 'open_now' | 'coverage' | 'accepting_new_patients' | 'specialty_codes' | 'total_count'> & {
    city: string
    email: string | null
    description_fr: string | null
    description_en: string | null
    offers_delivery: boolean
  }
  open_now: boolean
  services: ProviderService[]
  hours: OpeningHours[]
}

const text = (value: string | null, max = 80) => {
  const trimmed = value?.trim().slice(0, max)
  return trimmed ? trimmed : undefined
}
const flag = (value: string | null) => value === '1' || value === 'on' || value === 'true'
const coordinate = (value: string | null, min: number, max: number) => {
  const n = value === null ? NaN : Number(value)
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined
}

/** Reads a search from the URL. Anything invalid is ignored rather than failing. */
export function parseFilters(params: URLSearchParams): SearchFilters {
  const radius = Number(params.get('radius'))
  const network = params.get('network')
  const lat = coordinate(params.get('lat'), 44, 63)
  const lng = coordinate(params.get('lng'), -80, -57)
  const page = Number(params.get('page'))
  const lang = params.get('lang')
  return {
    service: text(params.get('service'), 40),
    q: text(params.get('q')),
    near: text(params.get('near'), 60),
    // Quebec only; a half-set coordinate is ignored.
    lat: lat !== undefined && lng !== undefined ? lat : undefined,
    lng: lat !== undefined && lng !== undefined ? lng : undefined,
    radius: (RADII_KM as readonly number[]).includes(radius) ? radius : DEFAULT_RADIUS_KM,
    network: network === 'public' || network === 'private' ? network : undefined,
    cost: [...new Set(params.getAll('cost'))].filter((c): c is CostFilter => c in COST_FILTERS),
    lang: lang && (LANGUAGES as readonly string[]).includes(lang) ? lang : undefined,
    open: flag(params.get('open')),
    wheelchair: flag(params.get('wheelchair')),
    accepting: flag(params.get('accepting')),
    bookable: flag(params.get('bookable')),
    page: Number.isInteger(page) && page > 1 ? Math.min(page, 50) : 1,
  }
}

/** The URL query for a search (only non-default values), e.g. for pagination links. */
export function filtersToParams(filters: Partial<SearchFilters>): URLSearchParams {
  const params = new URLSearchParams()
  const set = (key: string, value: string | number | undefined | false) => {
    if (value !== undefined && value !== false && value !== '') params.set(key, String(value))
  }
  set('service', filters.service)
  set('q', filters.q)
  set('near', filters.near)
  if (filters.lat !== undefined && filters.lng !== undefined) {
    set('lat', filters.lat.toFixed(5))
    set('lng', filters.lng.toFixed(5))
  }
  if (filters.radius && filters.radius !== DEFAULT_RADIUS_KM) set('radius', filters.radius)
  set('network', filters.network)
  for (const cost of filters.cost ?? []) params.append('cost', cost)
  set('lang', filters.lang)
  if (filters.open) set('open', 1)
  if (filters.wheelchair) set('wheelchair', 1)
  if (filters.accepting) set('accepting', 1)
  if (filters.bookable) set('bookable', 1)
  if (filters.page && filters.page > 1) set('page', filters.page)
  return params
}

export function coverageCodes(cost: CostFilter[]): Coverage[] | undefined {
  return cost.length ? cost.flatMap((c) => COST_FILTERS[c]) : undefined
}

export function specialtyName(specialty: Pick<Specialty, 'name_fr' | 'name_en'>, locale: Locale): string {
  return locale === 'fr' ? specialty.name_fr : specialty.name_en
}

export function specialtyDescription(specialty: Pick<Specialty, 'description_fr' | 'description_en'>, locale: Locale): string {
  return locale === 'fr' ? specialty.description_fr : specialty.description_en
}

/** "French, English" in the visitor's language. */
export function languageNames(codes: string[], intlLocale: string): string {
  const names = new Intl.DisplayNames([intlLocale], { type: 'language' })
  return codes.map((code) => names.of(code) ?? code).join(', ')
}

/** Canadian postal code or its first three characters (forward sortation area). */
export function postalAreaOf(input: string): string | null {
  const match = /^\s*([a-z]\d[a-z])\s*(\d[a-z]\d)?\s*$/i.exec(input)
  return match ? match[1]!.toUpperCase() : null
}
