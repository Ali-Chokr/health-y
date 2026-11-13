import { DEFAULT_LOCALE, isLocale, type Locale } from './config'
import type { MessageKey } from './messages'
import { createTranslator, type MessageParams } from './translator'

type MatchLike = { id: string; data?: unknown } | undefined

/** The language chosen by the root loader, for use in `meta` functions. */
export function localeFromMatches(matches: readonly MatchLike[]): Locale {
  const data = matches.find((match) => match?.id === 'root')?.data as { locale?: unknown } | undefined
  return isLocale(data?.locale) ? data.locale : DEFAULT_LOCALE
}

/** `<title>` and description for a page, in the visitor's language. */
export function pageMeta(
  matches: readonly MatchLike[],
  titleKey: MessageKey | null,
  options: { titleParams?: MessageParams; title?: string; descriptionKey?: MessageKey; description?: string } = {},
) {
  const { t } = createTranslator(localeFromMatches(matches))
  const name = t('app.name')
  const title = options.title ?? (titleKey ? t(titleKey, options.titleParams) : null)
  const description = options.description ?? (options.descriptionKey ? t(options.descriptionKey) : undefined)
  return [
    { title: title ? `${title} · ${name}` : name },
    ...(description ? [{ name: 'description', content: description }] : []),
  ]
}
