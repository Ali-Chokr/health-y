import { describe, expect, it } from 'vitest'
import { createTranslator, plainSpaces } from './translator'

describe('translator', () => {
  it('fills placeholders and formats numbers', () => {
    const { t } = createTranslator('fr')
    expect(t('me.hello', { email: 'pat@example.com' })).toBe('Bonjour, pat@example.com')
  })

  it('picks singular/plural forms (French counts 0 as singular)', () => {
    expect(createTranslator('fr').tp('find.results.count', 0)).toBe('0 résultat')
    expect(createTranslator('fr').tp('find.results.count', 2)).toBe('2 résultats')
    expect(createTranslator('en').tp('find.results.count', 1)).toBe('1 result')
    expect(createTranslator('en').tp('find.results.count', 0)).toBe('0 results')
  })

  it('formats dates in Montréal time, with the default style or custom fields', () => {
    const fr = createTranslator('fr')
    // 03:00 UTC on Nov 13 is still Nov 12 in Montréal.
    expect(fr.date('2026-11-13T03:00:00Z')).toBe('12 nov. 2026')
    expect(fr.date('2026-11-13T15:00:00Z', { weekday: 'long', day: 'numeric', month: 'long' })).toBe('vendredi 13 novembre')
    expect(createTranslator('en').time('2026-11-13T15:05:00Z')).toBe('10:05 a.m.')
  })

  it('uses plain spaces whatever version of the locale data formats the value', () => {
    const [noBreak, narrowNoBreak] = [String.fromCharCode(0xa0), String.fromCharCode(0x202f)]
    expect(plainSpaces(`1,2${noBreak}km`)).toBe('1,2 km')
    expect(plainSpaces(`10:30${narrowNoBreak}AM`)).toBe('10:30 AM')
    expect(plainSpaces('18 nov. 2026, 10 h 30')).toBe('18 nov. 2026, 10 h 30')
  })

  it('formats distances', () => {
    expect(createTranslator('fr').km(1.234)).toBe('1,2 km')
    expect(createTranslator('en').km(12)).toBe('12 km')
  })
})
