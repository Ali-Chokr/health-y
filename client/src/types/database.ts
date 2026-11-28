export type Profile = {
  id: string
  email: string
  full_name: string | null
  created_at: string
  updated_at: string
}

export type Medication = {
  id: string
  name: string
  description: string | null
  common_uses: string[] | null
  side_effects: string[] | null
  interactions: string[] | null
  created_at: string
  updated_at: string
}

export type Prescription = {
  id: string
  user_id: string
  /** Null when the medication isn't in the list (free-text name). */
  medication_id: string | null
  medication_name: string
  dosage: string
  unit: string
  frequency: string
  frequency_per_day: number
  /** 'HH:MM:SS', Montréal time. */
  dose_times: string[]
  start_date: string
  end_date: string | null
  /** When the current supply runs out (drives "running low" alerts). */
  supply_end_date: string | null
  notes: string | null
  is_active: boolean
  /** 'partner_confirmed' once a partner clinic confirmed it (only then renewable/orderable). */
  source: 'self_entered' | 'partner_confirmed'
  prescriber_provider_id: string | null
  quantity: string | null
  confirmed_at: string | null
  created_at: string
  updated_at: string
}

export type DoseLog = {
  id: string
  user_id: string
  prescription_id: string
  logged_at: string
  taken_at: string | null
  status: 'taken' | 'missed' | 'skipped'
  notes: string | null
  created_at: string
}

export type CreatePrescriptionInput = {
  medication_id: string
  medication_name: string
  dosage: string
  unit?: string
  frequency: string
  frequency_per_day: number
  start_date: string
  end_date?: string
  notes?: string
}

export type CreateDoseLogInput = {
  prescription_id: string
  logged_at: string
  taken_at?: string
  status: 'taken' | 'missed' | 'skipped'
  notes?: string
}
