import type { MyAppointment } from './booking.server'

export type AppointmentGroups = {
  /** Asked for, still waiting for the clinic's answer. */
  pending: MyAppointment[]
  /** Confirmed and still ahead. */
  upcoming: MyAppointment[]
  /** Everything else: done, declined, cancelled, or a time that has passed. */
  past: MyAppointment[]
}

/** Splits a patient's appointments for /me/appointments. `now` comes from the server. */
export function groupAppointments(appointments: MyAppointment[], now: string): AppointmentGroups {
  const nowMs = Date.parse(now)
  const startMs = (a: MyAppointment) => (a.slot ? Date.parse(a.slot.starts_at) : Number.POSITIVE_INFINITY)
  // Without a known time (shouldn't happen), an active booking still counts as ahead.
  const ahead = (a: MyAppointment) => startMs(a) >= nowMs
  const soonestFirst = (a: MyAppointment, b: MyAppointment) => startMs(a) - startMs(b)

  const pending = appointments.filter((a) => a.status === 'requested' && ahead(a)).sort(soonestFirst)
  const upcoming = appointments.filter((a) => a.status === 'confirmed' && ahead(a)).sort(soonestFirst)
  const active = new Set([...pending, ...upcoming])
  const past = appointments.filter((a) => !active.has(a)).sort((a, b) => soonestFirst(b, a))
  return { pending, upcoming, past }
}
