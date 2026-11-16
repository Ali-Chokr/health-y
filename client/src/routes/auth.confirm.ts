import { redirect } from 'react-router'
import type { EmailOtpType } from '@supabase/supabase-js'
import type { Route } from './+types/auth.confirm'
import { supabaseContext } from '@/features/auth/auth.server'
import { RESET_PATH } from '@/features/auth/authForms'
import { safeRedirect } from '@/utils/safeRedirect'

/**
 * Landing URL for the links in Supabase auth emails: sign-up confirmation, and password reset
 * (which continues to `next=/auth/reset`).
 *
 * Handles both link styles:
 * - `?code=...` from Supabase's default email templates. It must be opened in the browser
 *   the person used to sign up or to ask for the reset.
 * - `?token_hash=...&type=...` from a customised template, which works on any device.
 *
 * Add `<site>/auth/confirm` to Supabase → Authentication → URL Configuration → Redirect URLs.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  const supabase = context.get(supabaseContext)
  const next = safeRedirect(url.searchParams.get('next'), '/me')
  const code = url.searchParams.get('code')
  const tokenHash = url.searchParams.get('token_hash')
  const type = url.searchParams.get('type') as EmailOtpType | null

  let failed = true
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    failed = error !== null
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
    failed = error !== null
  }

  if (!failed) throw redirect(next)

  // A reset link that didn't work: offer to send a new one (keeping where the person was going).
  if (next === RESET_PATH || next.startsWith(`${RESET_PATH}?`)) {
    const params = new URLSearchParams(next.slice(RESET_PATH.length))
    params.set('error', 'link_expired')
    throw redirect(`/auth/forgot?${params}`)
  }
  throw redirect('/auth?error=confirmation_failed')
}
