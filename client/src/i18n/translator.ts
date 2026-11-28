import { INTL_LOCALES, TIME_ZONE, type Locale } from './config'
import { MESSAGES, type MessageKey } from './messages'

export type MessageParams = Record<string, string | number>

/** Message keys that come in a `.one` / `.other` pair. */
type PluralBase<K> = K extends `${infer Base}.one` ? (`${Base}.other` extends MessageKey ? Base : never) : never
export type PluralKey = PluralBase<MessageKey>

export type Translator = {
  locale: Locale
  /** BCP 47 tag for Intl and `<html lang>`: fr-CA or en-CA. */
  intlLocale: string
  t: (key: MessageKey, params?: MessageParams) => string
  /** Picks `key.one` or `key.other` for `count` (French counts 0 and 1 as singular) and passes `{count}`. */
  tp: (key: PluralKey, count: number, params?: MessageParams) => string
  /** Date in Montréal time, e.g. "13 nov. 2026". */
  date: (value: Date | string, options?: Intl.DateTimeFormatOptions) => string
  /** Time in Montréal time, e.g. "14 h 05" / "2:05 p.m.". */
  time: (value: Date | string) => string
  dateTime: (value: Date | string) => string
  number: (value: number, options?: Intl.NumberFormatOptions) => string
  /** Distance in kilometres, one decimal. */
  km: (value: number) => string
}

const FIELD_OPTIONS = ['weekday', 'era', 'year', 'month', 'day', 'hour', 'minute', 'second'] as const

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value)
}

export function createTranslator(locale: Locale): Translator {
  const intlLocale = INTL_LOCALES[locale]
  const messages: Record<string, string> = MESSAGES[locale]
  const plural = new Intl.PluralRules(intlLocale)
  const numberFormat = new Intl.NumberFormat(intlLocale)

  const interpolate = (template: string, params?: MessageParams) =>
    params
      ? template.replace(/\{(\w+)\}/g, (match, name: string) => {
          const value = params[name]
          if (value === undefined) return match
          return typeof value === 'number' ? plainSpaces(numberFormat.format(value)) : value
        })
      : template

  const t: Translator['t'] = (key, params) => interpolate(messages[key] ?? key, params)

  return {
    locale,
    intlLocale,
    t,
    tp: (key, count, params) => {
      const form = plural.select(count) === 'one' ? 'one' : 'other'
      return t(`${key}.${form}` as MessageKey, { count, ...params })
    },
    date: (value, options) =>
      plainSpaces(
        new Intl.DateTimeFormat(intlLocale, {
          // Intl refuses dateStyle together with individual fields (weekday, month, …).
          ...(options && FIELD_OPTIONS.some((field) => field in options) ? {} : { dateStyle: 'medium' }),
          timeZone: TIME_ZONE,
          ...options,
        }).format(toDate(value)),
      ),
    time: (value) => plainSpaces(new Intl.DateTimeFormat(intlLocale, { timeStyle: 'short', timeZone: TIME_ZONE }).format(toDate(value))),
    dateTime: (value) =>
      plainSpaces(
        new Intl.DateTimeFormat(intlLocale, { dateStyle: 'medium', timeStyle: 'short', timeZone: TIME_ZONE }).format(
          toDate(value),
        ),
      ),
    number: (value, options) => plainSpaces(new Intl.NumberFormat(intlLocale, options).format(value)),
    km: (value) =>
      plainSpaces(
        new Intl.NumberFormat(intlLocale, { style: 'unit', unit: 'kilometer', maximumFractionDigits: 1 }).format(value),
      ),
  }
}

/**
 * Intl puts a regular, a no-break (U+00A0) or a narrow no-break (U+202F) space between a number
 * and its unit or AM/PM, depending on the version of its locale data. The server and each
 * browser can have different versions, so a page rendered with one and hydrated with the other
 * would differ by one invisible character, and React would re-render it all. One kind of space
 * everywhere.
 */
export function plainSpaces(text: string): string {
  return text.replace(NO_BREAK_SPACES, ' ')
}

// U+00A0 and U+202F, written as codes so the source has no invisible characters.
const NO_BREAK_SPACES = new RegExp(`[${String.fromCharCode(0xa0, 0x202f)}]`, 'g')
