import type { SupabaseClient } from '@supabase/supabase-js'
import type { Prescription } from '@/types/database'
import type { PrescriptionInput } from './prescriptions'

export type DoseSlot = {
  prescription_id: string
  medication_name: string
  dosage: string
  unit: string
  scheduled_for: string
  status: 'taken' | 'skipped' | 'missed' | 'due' | 'pending'
}

export type AdherenceRow = {
  prescription_id: string
  medication_name: string
  scheduled: number
  taken: number
  skipped: number
  missed: number
}

export async function listMedicationChoices(supabase: SupabaseClient): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase.from('medications').select('id, name, name_fr').order('name')
  if (error) throw error
  return (data as { id: string; name: string; name_fr: string | null }[]).map((m) => ({
    id: m.id,
    name: m.name_fr && m.name_fr !== m.name ? `${m.name} (${m.name_fr})` : m.name,
  }))
}

export async function listPrescriptions(supabase: SupabaseClient, userId: string): Promise<Prescription[]> {
  const { data, error } = await supabase
    .from('prescriptions')
    .select('*')
    .eq('user_id', userId)
    .order('is_active', { ascending: false })
    .order('created_at', { ascending: false })
  if (error) throw error
  return data as Prescription[]
}

export async function getPrescription(supabase: SupabaseClient, userId: string, id: string): Promise<Prescription | null> {
  const { data, error } = await supabase.from('prescriptions').select('*').eq('id', id).eq('user_id', userId).maybeSingle()
  if (error) throw error
  return (data as Prescription | null) ?? null
}

async function medicationFields(supabase: SupabaseClient, input: PrescriptionInput) {
  const fromList = input.medication_id && input.medication_id !== 'other' ? input.medication_id : null
  let name = input.medication_name
  if (fromList && !name) {
    const { data, error } = await supabase.from('medications').select('name').eq('id', fromList).single()
    if (error) throw error
    name = data.name as string
  }
  return {
    medication_id: fromList,
    medication_name: name!,
    dosage: input.dosage,
    unit: input.unit,
    frequency: input.frequency ?? input.dose_times.join(', '),
    frequency_per_day: input.dose_times.length,
    dose_times: input.dose_times,
    start_date: input.start_date,
    end_date: input.end_date ?? null,
    supply_end_date: input.supply_end_date ?? null,
    notes: input.notes ?? null,
  }
}

export async function createPrescription(supabase: SupabaseClient, userId: string, input: PrescriptionInput) {
  const { error } = await supabase.from('prescriptions').insert({ ...(await medicationFields(supabase, input)), user_id: userId })
  if (error) throw error
}

export async function updatePrescription(supabase: SupabaseClient, userId: string, id: string, input: PrescriptionInput) {
  const { error } = await supabase
    .from('prescriptions')
    .update({ ...(await medicationFields(supabase, input)), updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
  if (error) throw error
}

/** Stops a medication today; its history stays. */
export async function endPrescription(supabase: SupabaseClient, userId: string, id: string, today: string) {
  const { error } = await supabase
    .from('prescriptions')
    .update({ is_active: false, end_date: today, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
  if (error) throw error
}

export async function deletePrescription(supabase: SupabaseClient, userId: string, id: string) {
  const { error } = await supabase.from('prescriptions').delete().eq('id', id).eq('user_id', userId)
  if (error) throw error
}

export async function getDoseSchedule(supabase: SupabaseClient): Promise<DoseSlot[]> {
  const { data, error } = await supabase.rpc('get_dose_schedule')
  if (error) throw error
  return (data ?? []) as DoseSlot[]
}

export async function logDose(supabase: SupabaseClient, prescriptionId: string, scheduledFor: string, status: 'taken' | 'skipped') {
  const { error } = await supabase.rpc('log_dose', {
    p_prescription_id: prescriptionId,
    p_scheduled_for: scheduledFor,
    p_status: status,
  })
  if (error) throw error
}

export async function getAdherence(supabase: SupabaseClient, days: number): Promise<AdherenceRow[]> {
  const { data, error } = await supabase.rpc('get_adherence', { p_days: days })
  if (error) throw error
  return (data ?? []) as AdherenceRow[]
}

/** Overall share of due doses that were taken, or null without data. */
export function adherenceRate(rows: AdherenceRow[]): { rate: number | null; taken: number; skipped: number; missed: number } {
  const total = rows.reduce((sum, r) => sum + r.scheduled, 0)
  const taken = rows.reduce((sum, r) => sum + r.taken, 0)
  return {
    rate: total ? taken / total : null,
    taken,
    skipped: rows.reduce((sum, r) => sum + r.skipped, 0),
    missed: rows.reduce((sum, r) => sum + r.missed, 0),
  }
}
