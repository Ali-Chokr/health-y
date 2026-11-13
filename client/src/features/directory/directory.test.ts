import { describe, expect, it } from 'vitest'
import { coverageCodes, filtersToParams, parseFilters, postalAreaOf, type Specialty } from './directory'
import { bestSpecialty, matchSpecialties, normalize } from './match'
import { interpretQuery } from './directory.server'
import { rateLimit } from '@/utils/rateLimit.server'

const specialty = (code: string, name_fr: string, name_en: string, synonyms: string[]): Specialty => ({
  code,
  kind: 'profession',
  name_fr,
  name_en,
  description_fr: '',
  description_en: '',
  synonyms,
  requires_referral: false,
  popular_rank: null,
})

const SPECIALTIES = [
  specialty('physiotherapy', 'Physiothérapie', 'Physiotherapy', ['physio', 'physiotherapeute']),
  specialty('blood_test', 'Prise de sang et analyses', 'Blood tests and lab work', ['prise de sang', 'blood test', 'lab']),
  specialty('dentistry', 'Dentiste', 'Dentist', ['dentiste', 'dent', 'dentist', 'teeth']),
  specialty('family_medicine', 'Médecin de famille', 'Family doctor', ['medecin', 'medecin de famille', 'gp']),
]

describe('search filters in the URL', () => {
  it('round-trips a full search', () => {
    const params = new URLSearchParams(
      'service=physiotherapy&near=H2T&radius=2&network=private&cost=insured&cost=covered&lang=es&open=1&wheelchair=1&accepting=1&bookable=1&page=3',
    )
    const filters = parseFilters(params)
    expect(filters).toMatchObject({ service: 'physiotherapy', near: 'H2T', radius: 2, network: 'private', cost: ['insured', 'covered'], lang: 'es', open: true, page: 3 })
    expect(parseFilters(filtersToParams(filters))).toEqual(filters)
  })

  it('ignores invalid values instead of failing', () => {
    const filters = parseFilters(new URLSearchParams('radius=999&network=secret&cost=free&lang=xx&page=-4&lat=48&lng=2'))
    expect(filters).toMatchObject({ radius: 5, network: undefined, cost: [], lang: undefined, page: 1, lat: undefined, lng: undefined })
  })

  it('keeps a GPS position only when both coordinates are in Quebec', () => {
    expect(parseFilters(new URLSearchParams('lat=45.52&lng=-73.58'))).toMatchObject({ lat: 45.52, lng: -73.58 })
    expect(parseFilters(new URLSearchParams('lat=45.52'))).toMatchObject({ lat: undefined, lng: undefined })
  })

  it('maps cost choices to coverage codes', () => {
    expect(coverageCodes(['covered', 'paid'])).toEqual(['ramq', 'public_network', 'private_paid'])
    expect(coverageCodes([])).toBeUndefined()
  })
})

describe('postal codes', () => {
  it('reads the postal area from full or partial codes', () => {
    expect(postalAreaOf('h2t 1s6')).toBe('H2T')
    expect(postalAreaOf('H2T1S6')).toBe('H2T')
    expect(postalAreaOf(' H2T ')).toBe('H2T')
    expect(postalAreaOf('Plateau')).toBeNull()
  })
})

describe('keyword matching', () => {
  it('normalizes accents and punctuation', () => {
    expect(normalize('  Échographie!! ')).toBe('echographie')
  })

  it('finds the type of care in everyday words, in both languages', () => {
    expect(bestSpecialty('physio', SPECIALTIES)).toBe('physiotherapy')
    expect(bestSpecialty('Prise de sang', SPECIALTIES)).toBe('blood_test')
    expect(bestSpecialty('dentist near me', SPECIALTIES)).toBe('dentistry')
    expect(bestSpecialty('physi', SPECIALTIES)).toBe('physiotherapy')
    expect(bestSpecialty('médecin de famille', SPECIALTIES)).toBe('family_medicine')
  })

  it('prefers the more specific phrase', () => {
    expect(matchSpecialties('medecin de famille', SPECIALTIES)[0]).toEqual({ code: 'family_medicine', score: 100 })
  })

  it('returns nothing for unrelated words', () => {
    expect(matchSpecialties('Clinique Rachel', SPECIALTIES)).toEqual([])
  })

  it('uses a keyword as the type of care, or else as a clinic name', () => {
    expect(interpretQuery({ q: 'physio' }, SPECIALTIES)).toEqual({ service: 'physiotherapy', name: undefined, fromKeyword: true })
    expect(interpretQuery({ q: 'Rachel' }, SPECIALTIES)).toEqual({ service: undefined, name: 'Rachel', fromKeyword: false })
    expect(interpretQuery({ service: 'dentistry', q: 'physio' }, SPECIALTIES)).toEqual({ service: 'dentistry', name: undefined, fromKeyword: false })
    expect(interpretQuery({ service: 'unknown' }, SPECIALTIES).service).toBeUndefined()
  })
})

describe('rate limiting', () => {
  it('allows up to the limit per window, then refuses until it resets', () => {
    const now = 1_000_000
    for (let i = 0; i < 3; i += 1) expect(rateLimit('test-key', 3, 60_000, now).ok).toBe(true)
    expect(rateLimit('test-key', 3, 60_000, now + 1)).toEqual({ ok: false, retryAfterMs: 59_999 })
    expect(rateLimit('test-key', 3, 60_000, now + 60_000).ok).toBe(true)
  })
})
