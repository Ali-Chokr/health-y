import { redirect } from 'react-router'
import type { EmailOtpType } from '@supabase/supabase-js'
import type { Route } from './+types/auth.confirm'
import { supabaseContext } from '@/features/auth/auth.server'
import { safeRedirect } from '@/utils/safeRedirect'

/**
 * Landing URL for the links in Supabase auth emails (e.g. sign-up confirmation).
 *
 * Handles both link styles:
 * - `?code=...` from Supabase's default email template. It must be opened in the browser
 *   the person signed up with.
 * - `?token_hash=...&type=...` from a customised template, which works on any device.
 *
 * Add `<site>/auth/confirm` to Supabase → Authentication → URL Configuration → Redirect URLs.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  const supabase = context.get(supabaseContext)
  const next = safeRedirect(url.searchParams.get('next'), '/dashboard')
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

  throw redirect(failed ? '/auth?error=confirmation_failed' : next)
}
