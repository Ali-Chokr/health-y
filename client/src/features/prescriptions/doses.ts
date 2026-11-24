import type { DoseSlot } from './prescriptions.server'

/** Today's doses of one medication, as the overview shows them. */
export type MedicationDay = {
  prescriptionId: string
  medicationName: string
  dosage: string
  unit: string
  /** Every dose today, in time order. */
  doses: DoseSlot[]
  /** The one dose to act on now; null once every dose today is logged. */
  current: DoseSlot | null
  /** Doses missed earlier today and not logged, besides the current one. */
  missedEarlier: number
  /** Doses taken or skipped. */
  logged: number
}

const isLogged = (dose: DoseSlot) => dose.status === 'taken' || dose.status === 'skipped'

/**
 * The dose to show now. One that's due right now comes first. Otherwise the latest missed one,
 * since it still needs an answer. Otherwise the next one to come. Later doses wait until the
 * current one is logged.
 */
export function currentDose(doses: DoseSlot[]): DoseSlot | null {
  const due = doses.find((d) => d.status === 'due')
  if (due) return due
  const missed = doses.filter((d) => d.status === 'missed')
  if (missed.length > 0) return missed.at(-1)!
  return doses.find((d) => d.status === 'pending') ?? null
}

/** Groups today's schedule by medication, in alphabetical order so the cards don't move around. */
export function groupByMedication(schedule: DoseSlot[], locale: string): MedicationDay[] {
  const byPrescription = new Map<string, DoseSlot[]>()
  for (const dose of schedule) {
    byPrescription.set(dose.prescription_id, [...(byPrescription.get(dose.prescription_id) ?? []), dose])
  }
  return [...byPrescription.values()]
    .map((doses) => {
      const sorted = [...doses].sort((a, b) => Date.parse(a.scheduled_for) - Date.parse(b.scheduled_for))
      const current = currentDose(sorted)
      const first = sorted[0]!
      return {
        prescriptionId: first.prescription_id,
        medicationName: first.medication_name,
        dosage: first.dosage,
        unit: first.unit,
        doses: sorted,
        current,
        missedEarlier: sorted.filter((d) => d.status === 'missed' && d !== current).length,
        logged: sorted.filter(isLogged).length,
      }
    })
    .sort((a, b) => a.medicationName.localeCompare(b.medicationName, locale, { sensitivity: 'base' }))
}
