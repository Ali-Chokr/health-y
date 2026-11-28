import { describe, expect, it } from 'vitest'
import { currentDose, groupByMedication } from './doses'
import type { DoseSlot } from './prescriptions.server'

const dose = (medication: string, time: string, status: DoseSlot['status']): DoseSlot => ({
  prescription_id: `rx-${medication}`,
  medication_name: medication,
  dosage: '1',
  unit: 'mg',
  scheduled_for: `2026-11-23T${time}:00Z`,
  status,
})
const times = (doses: DoseSlot[]) => doses.map((d) => d.scheduled_for.slice(11, 16))

describe('currentDose', () => {
  it('shows the next dose only once the earlier ones are logged', () => {
    expect(currentDose([dose('A', '13:00', 'pending'), dose('A', '20:00', 'pending')])?.scheduled_for).toContain('T13:00')
    expect(currentDose([dose('A', '13:00', 'taken'), dose('A', '20:00', 'pending')])?.scheduled_for).toContain('T20:00')
  })

  it('keeps a missed dose current until it is logged, but a dose due now comes first', () => {
    const morningMissed = [dose('A', '08:00', 'missed'), dose('A', '13:00', 'pending'), dose('A', '20:00', 'pending')]
    expect(currentDose(morningMissed)?.scheduled_for).toContain('T08:00')
    const noonDue = [dose('A', '08:00', 'missed'), dose('A', '13:00', 'due'), dose('A', '20:00', 'pending')]
    expect(currentDose(noonDue)?.scheduled_for).toContain('T13:00')
  })

  it('takes the latest of several missed doses, and nothing once all are logged', () => {
    expect(currentDose([dose('A', '08:00', 'missed'), dose('A', '13:00', 'missed')])?.scheduled_for).toContain('T13:00')
    expect(currentDose([dose('A', '08:00', 'taken'), dose('A', '13:00', 'skipped')])).toBeNull()
  })
})

describe('groupByMedication', () => {
  it('makes one entry per medication, alphabetically, with its doses in time order', () => {
    const days = groupByMedication(
      [
        dose('Metformine', '20:00', 'pending'),
        dose('atorvastatine', '21:00', 'pending'),
        dose('Metformine', '08:00', 'missed'),
        dose('Metformine', '13:00', 'due'),
      ],
      'fr',
    )
    expect(days.map((d) => d.medicationName)).toEqual(['atorvastatine', 'Metformine'])
    const metformine = days[1]!
    expect(times(metformine.doses)).toEqual(['08:00', '13:00', '20:00'])
    expect(metformine.current?.scheduled_for).toContain('T13:00')
    expect(metformine.missedEarlier).toBe(1)
    expect(metformine.logged).toBe(0)
  })

  it('counts logged doses and has no current dose once the day is done', () => {
    const [day] = groupByMedication([dose('A', '08:00', 'taken'), dose('A', '20:00', 'skipped')], 'fr')
    expect(day).toMatchObject({ current: null, logged: 2, missedEarlier: 0 })
  })
})
