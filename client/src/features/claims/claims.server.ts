import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

export const claimInput = z.object({
  contact_name: z.string().trim().min(2).max(120),
  role_title: z.string().trim().min(2).max(120),
  professional_order: z.string().trim().max(120).optional(),
  permit_number: z.string().trim().max(40).optional(),
  phone: z.string().trim().max(30).optional(),
  message: z.string().trim().max(1000).optional(),
})

export type Claim = {
  id: string
  provider_id: string
  contact_name: string
  role_title: string
  professional_order: string | null
  permit_number: string | null
  phone: string | null
  message: string | null
  status: 'pending' | 'approved' | 'rejected'
  created_at: string
  review_note: string | null
  provider?: { id: string; name: string } | null
}

export async function getMyClaim(supabase: SupabaseClient, userId: string, providerId: string): Promise<Claim | null> {
  const { data, error } = await supabase
    .from('partner_claims')
    .select('*')
    .eq('user_id', userId)
    .eq('provider_id', providerId)
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) throw error
  return (data?.[0] as Claim | undefined) ?? null
}

export async function submitClaim(supabase: SupabaseClient, providerId: string, input: z.infer<typeof claimInput>) {
  const { error } = await supabase.rpc('submit_partner_claim', {
    p_provider_id: providerId,
    p_contact_name: input.contact_name,
    p_role_title: input.role_title,
    p_professional_order: input.professional_order || null,
    p_permit_number: input.permit_number || null,
    p_phone: input.phone || null,
    p_message: input.message || null,
  })
  if (error) throw error
}

export async function listClaims(supabase: SupabaseClient, status: Claim['status']): Promise<Claim[]> {
  const { data, error } = await supabase
    .from('partner_claims')
    .select('*, provider:providers(id, name)')
    .eq('status', status)
    .order('created_at', { ascending: status === 'pending' })
    .limit(100)
  if (error) throw error
  return data as Claim[]
}

export async function reviewClaim(supabase: SupabaseClient, claimId: string, approve: boolean, note?: string) {
  const { error } = await supabase.rpc('review_partner_claim', { p_claim_id: claimId, p_approve: approve, p_note: note?.slice(0, 500) || null })
  if (error) throw error
}
