import type { SupabaseClient } from '@supabase/supabase-js'
import type { AppNotification } from '@/features/notifications/notifications'

// ---------------------------------------------------------------- notifications
export async function listNotifications(supabase: SupabaseClient, limit = 50): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('id, kind, data, read_at, created_at')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data as AppNotification[]
}

export async function markAllNotificationsRead(supabase: SupabaseClient) {
  const { error } = await supabase.rpc('mark_notifications_read')
  if (error) throw error
}

// ---------------------------------------------------------------- saved places
export type SavedProvider = {
  provider_id: string
  created_at: string
  provider: { id: string; name: string; type: string; address: string; phone: string | null } | null
}

export async function listSavedProviders(supabase: SupabaseClient): Promise<SavedProvider[]> {
  const { data, error } = await supabase
    .from('saved_providers')
    .select('provider_id, created_at, provider:providers(id, name, type, address, phone)')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data as unknown as SavedProvider[]
}

export async function isSaved(supabase: SupabaseClient, userId: string, providerId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('saved_providers')
    .select('provider_id')
    .eq('user_id', userId)
    .eq('provider_id', providerId)
    .maybeSingle()
  if (error) throw error
  return data !== null
}

export async function setSaved(supabase: SupabaseClient, userId: string, providerId: string, saved: boolean) {
  const { error } = saved
    ? await supabase
        .from('saved_providers')
        .upsert({ user_id: userId, provider_id: providerId }, { onConflict: 'user_id,provider_id', ignoreDuplicates: true })
    : await supabase.from('saved_providers').delete().eq('user_id', userId).eq('provider_id', providerId)
  if (error) throw error
}

// ---------------------------------------------------------------- privacy
export type AuditEntry = { id: number; occurred_at: string; action: string; entity_table: string; actor_id: string | null }

/** Actions recorded about the signed-in user (RLS shows only their own entries). */
export async function listMyAuditEntries(supabase: SupabaseClient): Promise<AuditEntry[]> {
  const { data, error } = await supabase
    .from('audit_log')
    .select('id, occurred_at, action, entity_table, actor_id')
    .order('occurred_at', { ascending: false })
    .limit(50)
  if (error) throw error
  return data as AuditEntry[]
}

export async function exportMyData(supabase: SupabaseClient): Promise<unknown> {
  const { data, error } = await supabase.rpc('export_my_data')
  if (error) throw error
  return data
}
