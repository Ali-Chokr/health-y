import type { SupabaseClient } from '@supabase/supabase-js'
import type { DoseLog, Medication, Prescription } from '@/types/database'
import type { PrescriptionInput } from './prescriptions'

export async function listMedications(supabase: SupabaseClient): Promise<Pick<Medication, 'id' | 'name'>[]> {
  const { data, error } = await supabase.from('medications').select('id, name').order('name')
  if (error) throw error
  return data
}

export async function listActivePrescriptions(supabase: SupabaseClient, userId: string): Promise<Prescription[]> {
  const { data, error } = await supabase
    .from('prescriptions')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data as Prescription[]
}

export async function listDoseLogsBetween(supabase: SupabaseClient, userId: string, from: Date, to: Date): Promise<DoseLog[]> {
  const { data, error } = await supabase
    .from('dose_logs')
    .select('*')
    .eq('user_id', userId)
    .gte('logged_at', from.toISOString())
    .lt('logged_at', to.toISOString())
    .order('logged_at', { ascending: false })
  if (error) throw error
  return data as DoseLog[]
}

export async function createPrescription(supabase: SupabaseClient, userId: string, input: PrescriptionInput) {
  const { data: medication, error: medicationError } = await supabase
    .from('medications')
    .select('name')
    .eq('id', input.medication_id)
    .single()
  if (medicationError) throw medicationError

  const { error } = await supabase.from('prescriptions').insert({ ...input, user_id: userId, medication_name: medication.name })
  if (error) throw error
}

export async function logDose(supabase: SupabaseClient, userId: string, prescriptionId: string, status: 'taken' | 'skipped') {
  const now = new Date().toISOString()
  const { error } = await supabase.from('dose_logs').insert({
    user_id: userId,
    prescription_id: prescriptionId,
    logged_at: now,
    taken_at: status === 'taken' ? now : null,
    status,
  })
  if (error) throw error
}
