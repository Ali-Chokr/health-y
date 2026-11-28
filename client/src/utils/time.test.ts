import { describe, expect, it } from 'vitest'
import { zonedDateString, zonedDayRange, zonedParts, zonedTimeToUtc } from './time'

describe('Montréal time helpers', () => {
  it('uses the Montréal date, not the UTC date, late in the evening', () => {
    // 03:00 UTC on Nov 13 is still 22:00 on Nov 12 in Montréal (UTC-5).
    const lateEvening = new Date('2026-11-13T03:00:00Z')
    expect(zonedDateString(lateEvening)).toBe('2026-11-12')
    expect(zonedParts(lateEvening)).toMatchObject({ day: 12, hour: 22, weekday: 4 })
  })

  it('gives the day range in UTC instants', () => {
    const { start, end } = zonedDayRange(new Date('2026-11-13T03:00:00Z'))
    expect(start.toISOString()).toBe('2026-11-12T05:00:00.000Z')
    expect(end.toISOString()).toBe('2026-11-13T05:00:00.000Z')
  })

  it('handles the 23-hour day when daylight saving time starts', () => {
    const { start, end } = zonedDayRange(new Date('2026-03-08T12:00:00Z'))
    expect(start.toISOString()).toBe('2026-03-08T05:00:00.000Z')
    expect(end.toISOString()).toBe('2026-03-09T04:00:00.000Z')
  })

  it('converts a summer wall-clock time (UTC-4)', () => {
    expect(zonedTimeToUtc(2026, 7, 1, 8, 30).toISOString()).toBe('2026-07-01T12:30:00.000Z')
  })
})
