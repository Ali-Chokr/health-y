import { TIME_ZONE } from '@/i18n/config'

export type ZonedParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  /** 0 = Sunday … 6 = Saturday */
  weekday: number
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(timeZone: string) {
  let formatter = formatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    })
    formatters.set(timeZone, formatter)
  }
  return formatter
}

/** The calendar date and wall-clock time of `instant` in `timeZone` (Montréal by default). */
export function zonedParts(instant: Date, timeZone = TIME_ZONE): ZonedParts {
  const parts = Object.fromEntries(formatterFor(timeZone).formatToParts(instant).map((p) => [p.type, p.value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAYS.indexOf(parts.weekday ?? ''),
  }
}

function offsetMs(instant: Date, timeZone: string): number {
  const p = zonedParts(instant, timeZone)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instant.getTime() / 1000) * 1000
}

/** The instant when the wall clock in `timeZone` shows the given date and time. */
export function zonedTimeToUtc(year: number, month: number, day: number, hour = 0, minute = 0, timeZone = TIME_ZONE): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute)
  const firstOffset = offsetMs(new Date(guess), timeZone)
  const candidate = guess - firstOffset
  const secondOffset = offsetMs(new Date(candidate), timeZone)
  return new Date(secondOffset === firstOffset ? candidate : guess - secondOffset)
}

/** Start (inclusive) and end (exclusive) of the Montréal calendar day containing `instant`. */
export function zonedDayRange(instant: Date, timeZone = TIME_ZONE): { start: Date; end: Date } {
  const p = zonedParts(instant, timeZone)
  const next = new Date(Date.UTC(p.year, p.month - 1, p.day + 1))
  return {
    start: zonedTimeToUtc(p.year, p.month, p.day, 0, 0, timeZone),
    end: zonedTimeToUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, 0, timeZone),
  }
}

/** "YYYY-MM-DD" for the Montréal calendar day containing `instant`. */
export function zonedDateString(instant: Date, timeZone = TIME_ZONE): string {
  const p = zonedParts(instant, timeZone)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}
