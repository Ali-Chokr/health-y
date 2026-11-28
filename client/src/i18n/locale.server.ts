import { createContext, type MiddlewareFunction } from 'react-router'
import { parseCookieHeader } from '@supabase/ssr'
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from './config'

/** The language for the current request. */
export const localeContext = createContext<Locale>(DEFAULT_LOCALE)

/** Saved choice (cookie) first, then the browser's preferred languages, then French. */
export function detectLocale(request: Request): Locale {
  const saved = parseCookieHeader(request.headers.get('Cookie') ?? '').find((c) => c.name === LOCALE_COOKIE)?.value
  if (isLocale(saved)) return saved

  for (const part of (request.headers.get('Accept-Language') ?? '').split(',')) {
    const base = part.split(';')[0]?.trim().toLowerCase().split('-')[0]
    if (isLocale(base)) return base
  }
  return DEFAULT_LOCALE
}

export const localeMiddleware: MiddlewareFunction<Response> = ({ request, context }) => {
  context.set(localeContext, detectLocale(request))
}
