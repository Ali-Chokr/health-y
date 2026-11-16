import { describe, expect, it } from 'vitest'
import { groupAppointments } from './appointments'
import type { AppointmentStatus, MyAppointment } from './booking.server'

const NOW = '2026-11-16T15:00:00.000Z'

function appointment(id: string, status: AppointmentStatus, startsAt: string | null): MyAppointment {
  return {
    id,
    status,
    reason: null,
    provider_note: null,
    provider: null,
    slot: startsAt ? { starts_at: startsAt, ends_at: startsAt, specialty_code: 'physiotherapy' } : null,
  }
}

const ids = (list: MyAppointment[]) => list.map((a) => a.id)

describe('groupAppointments', () => {
  it('puts requests waiting for the clinic in their own group, soonest first', () => {
    const groups = groupAppointments(
      [
        appointment('later-request', 'requested', '2026-11-20T14:00:00+00:00'),
        appointment('confirmed', 'confirmed', '2026-11-18T14:00:00+00:00'),
        appointment('soon-request', 'requested', '2026-11-17T14:00:00+00:00'),
      ],
      NOW,
    )
    expect(ids(groups.pending)).toEqual(['soon-request', 'later-request'])
    expect(ids(groups.upcoming)).toEqual(['confirmed'])
    expect(groups.past).toEqual([])
  })

  it('lists what is over, declined or cancelled as past, most recent first', () => {
    const groups = groupAppointments(
      [
        appointment('declined', 'declined', '2026-11-19T14:00:00+00:00'),
        appointment('old-request', 'requested', '2026-11-10T14:00:00+00:00'),
        appointment('done', 'completed', '2026-11-12T14:00:00+00:00'),
        appointment('cancelled', 'cancelled_by_patient', '2026-11-21T14:00:00+00:00'),
      ],
      NOW,
    )
    expect(groups.pending).toEqual([])
    expect(groups.upcoming).toEqual([])
    expect(ids(groups.past)).toEqual(['cancelled', 'declined', 'done', 'old-request'])
  })

  it('keeps an active booking ahead even when its time is unknown', () => {
    const groups = groupAppointments([appointment('no-slot', 'requested', null)], NOW)
    expect(ids(groups.pending)).toEqual(['no-slot'])
  })
})
