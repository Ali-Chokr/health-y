import { createClient } from '@supabase/supabase-js'
import { getServiceRoleKey, getSupabaseConfig } from '@/utils/env.server'

/**
 * Deletes a user's account (auth user + everything that cascades from it).
 * Uses the service role key, which bypasses every access rule: keep it on the server,
 * and use it for nothing else. Returns false when the key isn't configured.
 */
export async function deleteAuthUser(userId: string): Promise<boolean> {
  const serviceRoleKey = getServiceRoleKey()
  if (!serviceRoleKey) return false

  const admin = createClient(getSupabaseConfig().url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error } = await admin.auth.admin.deleteUser(userId)
  if (error) throw error
  return true
}
