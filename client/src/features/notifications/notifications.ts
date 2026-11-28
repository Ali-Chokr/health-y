import type { MessageKey } from '@/i18n/messages'
import type { Translator } from '@/i18n/translator'

export type AppNotification = {
  id: string
  kind: string
  data: Record<string, unknown>
  read_at: string | null
  created_at: string
}

const KNOWN_KINDS = new Set([
  'dose_missed',
  'supply_low',
  'appointment_requested',
  'appointment_confirmed',
  'appointment_declined',
  'appointment_cancelled',
  'confirmation_approved',
  'confirmation_rejected',
  'renewal_requested',
  'renewal_renewed',
  'renewal_appointment_needed',
  'renewal_declined',
  'order_accepted',
  'order_ready_for_pickup',
  'order_out_for_delivery',
  'order_completed',
  'order_rejected',
  'order_cancelled',
  'claim_approved',
  'portal_booking_requested',
  'portal_confirmation_requested',
  'portal_renewal_requested',
  'portal_order_placed',
  'claim_rejected',
])

/** Turns a stored notification into text (in the reader's language) and a link. */
export function describeNotification(n: AppNotification, i18n: Translator): { text: string; href: string } {
  const str = (key: string) => (typeof n.data[key] === 'string' ? (n.data[key] as string) : '')
  const when = str('scheduled_for') || str('starts_at')
  const params = {
    medication: str('medication_name'),
    provider: str('provider_name'),
    time: when ? i18n.time(when) : '',
    date: str('supply_end_date') ? i18n.date(`${str('supply_end_date')}T12:00:00`) : when ? i18n.dateTime(when) : '',
  }
  const key = (KNOWN_KINDS.has(n.kind) ? `notif.${n.kind}` : 'notif.unknown') as MessageKey

  const portalTab: Record<string, string> = {
    portal_booking_requested: 'bookings',
    portal_confirmation_requested: 'requests',
    portal_renewal_requested: 'requests',
    portal_order_placed: 'orders',
  }
  const href = portalTab[n.kind] && str('provider_id')
    ? `/portal/${str('provider_id')}/${portalTab[n.kind]}`
    : n.kind.startsWith('appointment_')
    ? '/me/appointments'
    : n.kind.startsWith('order_') || n.kind.startsWith('renewal_') || n.kind.startsWith('confirmation_')
      ? '/me/orders'
      : n.kind.startsWith('claim_')
        ? '/portal'
        : n.kind === 'supply_low' && str('prescription_id')
          ? `/me/prescriptions/${str('prescription_id')}`
          : '/me'

  return { text: i18n.t(key, params), href }
}
