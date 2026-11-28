import type { SupabaseClient } from '@supabase/supabase-js'

export type PartnerChoice = { id: string; name: string; offers_delivery: boolean }

export async function listPartners(supabase: SupabaseClient, kind: 'clinics' | 'pharmacies'): Promise<PartnerChoice[]> {
  const query = supabase.from('providers').select('id, name, offers_delivery').eq('is_partner', true).order('name').limit(200)
  const { data, error } = kind === 'pharmacies' ? await query.eq('type', 'pharmacy') : await query.neq('type', 'pharmacy')
  if (error) throw error
  return data as PartnerChoice[]
}

export type RequestError = 'duplicate' | 'noDelivery' | 'address' | 'generic'

/** Runs a patient request; known refusals come back as a code instead of an exception. */
async function attempt(call: PromiseLike<{ error: { message: string; code?: string } | null }>): Promise<{ ok: true } | { ok: false; error: RequestError }> {
  const { error } = await call
  if (!error) return { ok: true }
  if (error.code === '23505' || /duplicate/i.test(error.message)) return { ok: false, error: 'duplicate' }
  if (/does not deliver/i.test(error.message)) return { ok: false, error: 'noDelivery' }
  if (/address required/i.test(error.message)) return { ok: false, error: 'address' }
  return { ok: false, error: 'generic' }
}

export const requestConfirmation = (supabase: SupabaseClient, prescriptionId: string, providerId: string) =>
  attempt(supabase.rpc('request_prescription_confirmation', { p_prescription_id: prescriptionId, p_provider_id: providerId }))

export const requestRenewal = (supabase: SupabaseClient, prescriptionId: string, providerId?: string) =>
  attempt(supabase.rpc('request_renewal', { p_prescription_id: prescriptionId, p_provider_id: providerId ?? null }))

/** Cancels the patient's own pending confirmation or renewal request (refused once the clinic answered). */
export const cancelRequest = (supabase: SupabaseClient, kind: 'confirmation' | 'renewal', requestId: string) =>
  attempt(
    supabase.rpc(kind === 'confirmation' ? 'cancel_confirmation_request' : 'cancel_renewal_request', {
      p_request_id: requestId,
    }),
  )

export const placeOrder = (supabase: SupabaseClient, input: { prescriptionId: string; pharmacyId: string; fulfilment: 'pickup' | 'delivery'; address?: string }) =>
  attempt(
    supabase.rpc('place_medication_order', {
      p_prescription_id: input.prescriptionId,
      p_pharmacy_id: input.pharmacyId,
      p_fulfilment: input.fulfilment,
      p_delivery_address: input.fulfilment === 'delivery' ? (input.address?.slice(0, 300) ?? '') : null,
    }),
  )

export async function cancelOrder(supabase: SupabaseClient, orderId: string) {
  const { error } = await supabase.rpc('cancel_medication_order', { p_order_id: orderId })
  if (error) throw error
}

export async function setRenewalAlerts(supabase: SupabaseClient, providerId: string, enabled: boolean) {
  const { error } = await supabase.rpc('set_renewal_alerts', { p_provider_id: providerId, p_enabled: enabled })
  if (error) throw error
}

export async function revokeConsents(supabase: SupabaseClient, providerId: string) {
  const { error } = await supabase.rpc('revoke_consents', { p_provider_id: providerId })
  if (error) throw error
}

export type Consent = { provider_id: string; scope: 'prescriptions' | 'renewal_alerts'; granted_at: string; provider: { id: string; name: string } | null }

export async function listMyConsents(supabase: SupabaseClient, userId: string): Promise<Consent[]> {
  const { data, error } = await supabase
    .from('consents')
    .select('provider_id, scope, granted_at, provider:providers(id, name)')
    .eq('patient_id', userId)
    .is('revoked_at', null)
    .order('granted_at')
  if (error) throw error
  return data as unknown as Consent[]
}

type Named = { id: string; name: string } | null

export type MyRequest = {
  kind: 'confirmation' | 'renewal'
  id: string
  status: string
  note: string | null
  origin: string | null
  created_at: string
  provider: Named
  prescription: { id: string; medication_name: string } | null
}

export type MyOrder = {
  id: string
  status: string
  fulfilment: 'pickup' | 'delivery'
  note: string | null
  created_at: string
  pharmacy: Named
  prescription: { id: string; medication_name: string } | null
}

export async function listMyRequestsAndOrders(supabase: SupabaseClient, userId: string): Promise<{ requests: MyRequest[]; orders: MyOrder[] }> {
  const [confirmations, renewals, orders] = await Promise.all([
    supabase
      .from('prescription_confirmations')
      .select('id, status, note, created_at, provider:providers(id, name), prescription:prescriptions(id, medication_name)')
      .eq('patient_id', userId)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('renewal_requests')
      .select('id, status, note, origin, created_at, provider:providers(id, name), prescription:prescriptions(id, medication_name)')
      .eq('patient_id', userId)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('medication_orders')
      .select('id, status, fulfilment, note, created_at, pharmacy:providers(id, name), prescription:prescriptions(id, medication_name)')
      .eq('patient_id', userId)
      .order('created_at', { ascending: false })
      .limit(50),
  ])
  for (const result of [confirmations, renewals, orders]) if (result.error) throw result.error

  const requests = [
    ...((confirmations.data ?? []) as unknown as Omit<MyRequest, 'kind' | 'origin'>[]).map((r) => ({ ...r, kind: 'confirmation' as const, origin: null })),
    ...((renewals.data ?? []) as unknown as Omit<MyRequest, 'kind'>[]).map((r) => ({ ...r, kind: 'renewal' as const })),
  ].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
  return { requests, orders: (orders.data ?? []) as unknown as MyOrder[] }
}

/** Pending confirmation for a prescription, and whether renewal alerts are on for its prescriber. */
export async function getConfirmationState(supabase: SupabaseClient, userId: string, prescriptionId: string, prescriberId: string | null) {
  const [pending, alerts, prescriber] = await Promise.all([
    supabase
      .from('prescription_confirmations')
      .select('id, provider:providers(id, name)')
      .eq('prescription_id', prescriptionId)
      .eq('status', 'pending')
      .maybeSingle(),
    prescriberId
      ? supabase
          .from('consents')
          .select('scope')
          .eq('patient_id', userId)
          .eq('provider_id', prescriberId)
          .eq('scope', 'renewal_alerts')
          .is('revoked_at', null)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    prescriberId ? supabase.from('providers').select('id, name').eq('id', prescriberId).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ])
  return {
    pendingWith: ((pending.data as { provider: Named } | null)?.provider ?? null) as Named,
    pendingRequestId: (pending.data as { id: string } | null)?.id ?? null,
    renewalAlerts: Boolean(alerts.data),
    prescriber: (prescriber.data as Named) ?? null,
  }
}

export type ConfirmationStatus =
  | { state: 'confirmed'; provider: { id: string; name: string } }
  | { state: 'pending'; provider: { id: string; name: string }; requestId: string }
  | { state: 'none' }

/** Where each prescription stands with the clinics, for the medication list (two queries in all). */
export async function listConfirmationStatus(
  supabase: SupabaseClient,
  prescriptions: { id: string; source: string; prescriber_provider_id: string | null }[],
): Promise<Record<string, ConfirmationStatus>> {
  const status: Record<string, ConfirmationStatus> = Object.fromEntries(prescriptions.map((p) => [p.id, { state: 'none' }]))
  if (prescriptions.length === 0) return status

  const prescriberIds = [
    ...new Set(prescriptions.filter((p) => p.source === 'partner_confirmed' && p.prescriber_provider_id).map((p) => p.prescriber_provider_id!)),
  ]
  const [pending, prescribers] = await Promise.all([
    supabase
      .from('prescription_confirmations')
      .select('id, prescription_id, provider:providers(id, name)')
      .eq('status', 'pending')
      .in('prescription_id', prescriptions.map((p) => p.id)),
    prescriberIds.length ? supabase.from('providers').select('id, name').in('id', prescriberIds) : Promise.resolve({ data: [], error: null }),
  ])
  if (pending.error) throw pending.error
  if (prescribers.error) throw prescribers.error

  const names = new Map((prescribers.data as { id: string; name: string }[]).map((p) => [p.id, p]))
  for (const p of prescriptions) {
    const prescriber = p.source === 'partner_confirmed' && p.prescriber_provider_id ? names.get(p.prescriber_provider_id) : undefined
    if (prescriber) status[p.id] = { state: 'confirmed', provider: prescriber }
  }
  for (const row of pending.data as unknown as { id: string; prescription_id: string; provider: { id: string; name: string } | null }[]) {
    if (row.provider && status[row.prescription_id]?.state === 'none') {
      status[row.prescription_id] = { state: 'pending', provider: row.provider, requestId: row.id }
    }
  }
  return status
}
