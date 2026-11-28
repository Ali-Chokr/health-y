import type { SupabaseClient } from '@supabase/supabase-js'

export type Slot = { id: string; provider_id: string; specialty_code: string; starts_at: string; ends_at: string; status: 'open' | 'booked' | 'cancelled' }

export type AppointmentStatus = 'requested' | 'confirmed' | 'declined' | 'cancelled_by_patient' | 'cancelled_by_provider' | 'completed'

export type MyAppointment = {
  id: string
  status: AppointmentStatus
  reason: string | null
  provider_note: string | null
  provider: { id: string; name: string; address: string; phone: string | null } | null
  slot: { starts_at: string; ends_at: string; specialty_code: string } | null
}

/** Open slots in the coming days (public: RLS shows only partners taking online bookings). */
export async function listOpenSlots(supabase: SupabaseClient, providerId: string, days = 14): Promise<Slot[]> {
  const now = new Date()
  const until = new Date(now.getTime() + days * 86_400_000)
  const { data, error } = await supabase
    .from('appointment_slots')
    .select('id, provider_id, specialty_code, starts_at, ends_at, status')
    .eq('provider_id', providerId)
    .eq('status', 'open')
    .gte('starts_at', new Date(now.getTime() + 3_600_000).toISOString())
    .lt('starts_at', until.toISOString())
    .order('starts_at')
    .limit(60)
  if (error) throw error
  return data as Slot[]
}

export async function getSlot(supabase: SupabaseClient, slotId: string): Promise<Slot | null> {
  const { data, error } = await supabase
    .from('appointment_slots')
    .select('id, provider_id, specialty_code, starts_at, ends_at, status')
    .eq('id', slotId)
    .maybeSingle()
  if (error) throw error
  return (data as Slot | null) ?? null
}

export type BookingError = 'taken' | 'tooSoon' | 'unavailable'

/** Books the slot; returns a known error code instead of throwing for the usual refusals. */
export async function bookSlot(supabase: SupabaseClient, slotId: string, reason?: string): Promise<{ ok: true } | { ok: false; error: BookingError }> {
  const { error } = await supabase.rpc('book_slot', { p_slot_id: slotId, p_reason: reason?.slice(0, 500) || null })
  if (!error) return { ok: true }
  if (/no longer available|duplicate/i.test(error.message)) return { ok: false, error: 'taken' }
  if (/too soon/i.test(error.message)) return { ok: false, error: 'tooSoon' }
  if (/not available here|not found/i.test(error.message)) return { ok: false, error: 'unavailable' }
  throw error
}

export async function listMyAppointments(supabase: SupabaseClient, userId: string): Promise<MyAppointment[]> {
  const { data, error } = await supabase
    .from('appointments')
    .select('id, status, reason, provider_note, provider:providers(id, name, address, phone), slot:appointment_slots(starts_at, ends_at, specialty_code)')
    .eq('patient_id', userId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw error
  return data as unknown as MyAppointment[]
}

export async function cancelAppointment(supabase: SupabaseClient, appointmentId: string) {
  const { error } = await supabase.rpc('cancel_appointment', { p_appointment_id: appointmentId })
  if (error) throw error
}
