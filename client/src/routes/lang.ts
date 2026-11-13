import { redirect } from 'react-router'
import { serializeCookieHeader } from '@supabase/ssr'
import type { Route } from './+types/lang'
import { LOCALE_COOKIE, isLocale } from '@/i18n/config'
import { safeRedirect } from '@/utils/safeRedirect'

/** POST /lang: remembers the chosen language for a year and returns to the same page. */
export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData()
  const lang = form.get('lang')
  const to = safeRedirect(form.get('redirectTo'), '/')
  if (!isLocale(lang)) throw redirect(to)

  throw redirect(to, {
    headers: {
      'Set-Cookie': serializeCookieHeader(LOCALE_COOKIE, lang, {
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
        sameSite: 'lax',
      }),
    },
  })
}

export function loader() {
  throw redirect('/')
}
