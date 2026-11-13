export const LOCALES = ['fr', 'en'] as const
export type Locale = (typeof LOCALES)[number]

/** Quebec: French is the default language (Charter of the French Language). */
export const DEFAULT_LOCALE: Locale = 'fr'

/** Cookie that remembers the visitor's language choice. */
export const LOCALE_COOKIE = 'health_y_lang'

/** Every date and time in the app is shown in Montréal time. */
export const TIME_ZONE = 'America/Montreal'

export const INTL_LOCALES: Record<Locale, string> = { fr: 'fr-CA', en: 'en-CA' }

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value)
}

export function otherLocale(locale: Locale): Locale {
  return locale === 'fr' ? 'en' : 'fr'
}
