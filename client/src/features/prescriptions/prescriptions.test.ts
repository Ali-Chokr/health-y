import { describe, expect, it } from 'vitest'
import { prescriptionFormValues, prescriptionInput } from './prescriptions'
import { adherenceRate } from './prescriptions.server'
import { describeNotification } from '@/features/notifications/notifications'
import { createTranslator } from '@/i18n/translator'

function form(entries: [string, string][]) {
  const data = new FormData()
  for (const [key, value] of entries) data.append(key, value)
  return prescriptionFormValues(data)
}

const base: [string, string][] = [
  ['dosage', '500'],
  ['unit', 'mg'],
  ['start_date', '2026-11-01'],
]

describe('prescription form', () => {
  it('keeps the filled dose times, sorted and without duplicates', () => {
    const parsed = prescriptionInput.parse(
      form([...base, ['medication_id', 'other'], ['medication_name', 'Vitamine D'], ['dose_times', '20:00'], ['dose_times', ''], ['dose_times', '08:00'], ['dose_times', '08:00']]),
    )
    expect(parsed.dose_times).toEqual(['08:00', '20:00'])
  })

  it('needs a name when the medication is not from the list', () => {
    const result = prescriptionInput.safeParse(form([...base, ['medication_id', 'other'], ['dose_times', '08:00']]))
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((i) => i.path[0])).toContain('medication_name')
  })

  it('needs at least one dose time and a valid end date', () => {
    const result = prescriptionInput.safeParse(
      form([...base, ['medication_id', '11111111-1111-4111-8111-111111111111'], ['end_date', '2026-10-01']]),
    )
    expect(result.error?.issues.map((i) => i.path[0])).toEqual(expect.arrayContaining(['dose_times', 'end_date']))
  })

})

describe('adherence', () => {
  it('adds up every prescription', () => {
    expect(
      adherenceRate([
        { prescription_id: 'a', medication_name: 'A', scheduled: 10, taken: 8, skipped: 1, missed: 1 },
        { prescription_id: 'b', medication_name: 'B', scheduled: 10, taken: 10, skipped: 0, missed: 0 },
      ]),
    ).toEqual({ rate: 0.9, taken: 18, skipped: 1, missed: 1 })
    expect(adherenceRate([]).rate).toBeNull()
  })
})

describe('notifications', () => {
  const notification = (kind: string, data: Record<string, unknown>) => ({ id: '1', kind, data, read_at: null, created_at: '2026-11-11T15:00:00Z' })

  it('describes each kind in the reader language, with a link', () => {
    const fr = createTranslator('fr')
    expect(describeNotification(notification('dose_missed', { medication_name: 'Metformine', scheduled_for: '2026-11-11T13:00:00Z' }), fr)).toEqual({
      text: 'Dose de Metformine prévue à 08 h 00 non notée.',
      href: '/me',
    })
    const en = createTranslator('en')
    expect(describeNotification(notification('supply_low', { medication_name: 'Metformin', supply_end_date: '2026-11-20', prescription_id: 'p1' }), en)).toEqual({
      text: 'Running low on Metformin: supply ends Nov 20, 2026.',
      href: '/me/prescriptions/p1',
    })
  })

  it('falls back gracefully for unknown kinds', () => {
    expect(describeNotification(notification('something_new', {}), createTranslator('en')).text).toBe('New notification.')
  })
})
