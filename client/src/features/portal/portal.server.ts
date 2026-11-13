import { data, type RouterContextProvider } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import type { OpeningHours } from '@/features/directory/directory'
import type { Slot } from '@/features/booking/booking.server'

export type Membership = { provider_id: string; role: 'owner' | 'staff'; provider: { id: string; name: string; type: string } | null }

export async function listMyMemberships(supabase: SupabaseClient, userId: string): Promise<Membership[]> {
  const { data: rows, error } = await supabase
    .from('provider_members')
    .select('provider_id, role, provider:providers(id, name, type)')
    .eq('user_id', userId)
  if (error) throw error
  return rows as unknown as Membership[]
}

/**
 * The portal guard: signed in AND on this provider's team. Others get a 404.
 * Database functions check membership again on every write.
 */
export async function requireMember(args: { url: URL; context: Readonly<RouterContextProvider>; providerId: string }) {
  const user = requireUser(args)
  const supabase = args.context.get(supabaseContext)
  const { data: membership } = await supabase
    .from('provider_members')
    .select('role')
    .eq('provider_id', args.providerId)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!membership) throw data(null, { status: 404 })
  return { user, supabase, role: membership.role as 'owner' | 'staff' }
}

export type PortalAppointment = {
  id: string
  status: string
  reason: string | null
  provider_note: string | null
  starts_at: string
  ends_at: string
  specialty_code: string
  patient_email: string | null
  patient_name: string | null
  created_at: string
}

export async function listPortalAppointments(supabase: SupabaseClient, providerId: string): Promise<PortalAppointment[]> {
  const { data: rows, error } = await supabase.rpc('portal_list_appointments', { p_provider_id: providerId })
  if (error) throw error
  return (rows ?? []) as PortalAppointment[]
}

export async function respondAppointment(supabase: SupabaseClient, appointmentId: string, action: string, note?: string) {
  const { error } = await supabase.rpc('portal_respond_appointment', {
    p_appointment_id: appointmentId,
    p_action: action,
    p_note: note?.slice(0, 500) || null,
  })
  if (error) throw error
}

export async function listProviderSlots(supabase: SupabaseClient, providerId: string): Promise<Slot[]> {
  const { data: rows, error } = await supabase
    .from('appointment_slots')
    .select('id, provider_id, specialty_code, starts_at, ends_at, status')
    .eq('provider_id', providerId)
    .neq('status', 'cancelled')
    .gte('starts_at', new Date().toISOString())
    .order('starts_at')
    .limit(200)
  if (error) throw error
  return rows as Slot[]
}

export async function createSlots(
  supabase: SupabaseClient,
  input: { providerId: string; specialtyCode: string; date: string; start: string; end: string; duration: number },
): Promise<number> {
  const { data: count, error } = await supabase.rpc('portal_create_slots', {
    p_provider_id: input.providerId,
    p_specialty_code: input.specialtyCode,
    p_date: input.date,
    p_start: input.start,
    p_end: input.end,
    p_duration_minutes: input.duration,
  })
  if (error) throw error
  return Number(count ?? 0)
}

export async function cancelSlot(supabase: SupabaseClient, slotId: string) {
  const { error } = await supabase.rpc('portal_cancel_slot', { p_slot_id: slotId })
  if (error) throw error
}

export type ListingInput = {
  phone: string
  email: string
  website: string
  bookingUrl: string
  languages: string[]
  wheelchair: boolean | null
  descriptionFr: string
  descriptionEn: string
  bookingEnabled: boolean
  offersDelivery: boolean
}

export async function updateListing(supabase: SupabaseClient, providerId: string, input: ListingInput) {
  const { error } = await supabase.rpc('portal_update_listing', {
    p_provider_id: providerId,
    p_phone: input.phone,
    p_email: input.email,
    p_website: input.website,
    p_booking_url: input.bookingUrl,
    p_languages: input.languages,
    p_wheelchair_accessible: input.wheelchair,
    p_description_fr: input.descriptionFr,
    p_description_en: input.descriptionEn,
    p_booking_enabled: input.bookingEnabled,
    p_offers_delivery: input.offersDelivery,
  })
  if (error) throw error
}

export async function updateService(
  supabase: SupabaseClient,
  providerId: string,
  input: { specialtyCode: string; accepting: boolean | null; priceFromCents: number | null; waitDays: number | null },
) {
  const { error } = await supabase.rpc('portal_update_service', {
    p_provider_id: providerId,
    p_specialty_code: input.specialtyCode,
    p_accepting_new_patients: input.accepting,
    p_price_from_cents: input.priceFromCents,
    p_wait_days: input.waitDays,
  })
  if (error) throw error
}

export async function setHours(supabase: SupabaseClient, providerId: string, hours: OpeningHours[]) {
  const { error } = await supabase.rpc('portal_set_hours', { p_provider_id: providerId, p_hours: hours })
  if (error) throw error
}
