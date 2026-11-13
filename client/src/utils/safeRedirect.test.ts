import { describe, expect, it } from 'vitest'
import { safeRedirect } from './safeRedirect'

describe('safeRedirect', () => {
  it('keeps paths on this site, including query and hash', () => {
    expect(safeRedirect('/dashboard')).toBe('/dashboard')
    expect(safeRedirect('/dashboard?tab=today#doses')).toBe('/dashboard?tab=today#doses')
  })

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    'dashboard',
    '',
  ])('rejects %j', (to) => {
    expect(safeRedirect(to, '/fallback')).toBe('/fallback')
  })

  it('falls back when there is no usable value', () => {
    expect(safeRedirect(null)).toBe('/')
    expect(safeRedirect(undefined, '/dashboard')).toBe('/dashboard')
    expect(safeRedirect(new File([], 'x.txt'), '/dashboard')).toBe('/dashboard')
  })
})
