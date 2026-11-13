import type { SupabaseClient } from '@supabase/supabase-js'

/** What the header needs to know about the signed-in user. */
export type AccountSummary = {
  isAdmin: boolean
  /** Clinics and pharmacies this user can manage in the partner portal. */
  portalProviderCount: number
  unreadNotifications: number
}

const NONE: AccountSummary = { isAdmin: false, portalProviderCount: 0, unreadNotifications: 0 }

/**
 * One database call (get_my_account_summary) per page load for signed-in users.
 * If it fails (e.g. a migration isn't applied yet), the app carries on without the extras.
 */
export async function getAccountSummary(supabase: SupabaseClient): Promise<AccountSummary> {
  const { data, error } = await supabase.rpc('get_my_account_summary')
  if (error || !data) {
    if (error) console.warn(`get_my_account_summary failed: ${error.message}`)
    return NONE
  }
  const summary = data as { is_admin?: boolean; portal_provider_count?: number; unread_notifications?: number }
  return {
    isAdmin: summary.is_admin === true,
    portalProviderCount: Number(summary.portal_provider_count ?? 0),
    unreadNotifications: Number(summary.unread_notifications ?? 0),
  }
}
