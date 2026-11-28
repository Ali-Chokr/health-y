import { useFetcher } from 'react-router'
import type { Route } from './+types/PortalBookingsPage'
import { listPortalAppointments, requireMember, respondAppointment, type PortalAppointment } from '@/features/portal/portal.server'
import { listSpecialties } from '@/features/directory/directory.server'
import { specialtyName } from '@/features/directory/directory'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { Button } from '@/components/ui/Button'
import { Badge, Card, EmptyState, SectionTitle } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'portal.tabs.bookings')

export async function loader({ params, url, context }: Route.LoaderArgs) {
  const { supabase } = await requireMember({ url, context, providerId: params.providerId })
  const [appointments, specialties] = await Promise.all([listPortalAppointments(supabase, params.providerId), listSpecialties(supabase)])
  return { appointments, specialties, now: new Date().toISOString() }
}

export async function action({ request, params, url, context }: Route.ActionArgs) {
  const { supabase } = await requireMember({ url, context, providerId: params.providerId })
  const form = await request.formData()
  const action = String(form.get('action') ?? '')
  if (!['confirm', 'decline', 'cancel', 'complete'].includes(action)) return { ok: false }
  await respondAppointment(supabase, String(form.get('appointment_id') ?? ''), action, String(form.get('note') ?? '').trim())
  return { ok: true }
}

export default function PortalBookingsPage({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  const { appointments, now } = loaderData
  const requests = appointments.filter((a) => a.status === 'requested')
  const upcoming = appointments.filter((a) => a.status === 'confirmed' && a.starts_at >= now)
  const other = appointments.filter((a) => !requests.includes(a) && !upcoming.includes(a))

  const section = (title: MessageKey, items: PortalAppointment[]) => (
    <section className="space-y-3">
      <SectionTitle>{t(title)}</SectionTitle>
      {items.length === 0 ? (
        <EmptyState title={t('portal.bookings.none')} />
      ) : (
        <ul className="space-y-3">
          {items.map((a) => (
            <BookingItem key={a.id} appointment={a} specialties={loaderData.specialties} />
          ))}
        </ul>
      )}
    </section>
  )

  return (
    <div className="space-y-6">
      {section('portal.bookings.requests', requests)}
      {section('portal.bookings.upcoming', upcoming)}
      {other.length > 0 && section('portal.bookings.other', other)}
    </div>
  )
}

function BookingItem({ appointment: a, specialties }: { appointment: PortalAppointment; specialties: Route.ComponentProps['loaderData']['specialties'] }) {
  const { t, dateTime, locale } = useI18n()
  const fetcher = useFetcher()
  const busy = fetcher.state !== 'idle'
  const specialty = specialties.find((s) => s.code === a.specialty_code)
  const actions = a.status === 'requested' ? (['confirm', 'decline'] as const) : a.status === 'confirmed' ? (['complete', 'cancel'] as const) : []

  return (
    <Card as="li" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {dateTime(a.starts_at)}
          {specialty && <span className="font-normal text-ink-2"> · {specialtyName(specialty, locale)}</span>}
        </p>
        <Badge>{t(`appointment.status.${a.status}` as MessageKey)}</Badge>
      </div>
      <p className="text-sm">{t('portal.bookings.patient', { name: a.patient_name || a.patient_email || '—' })}</p>
      {a.reason && <p className="text-sm text-ink-2">{t('portal.bookings.reason', { reason: a.reason })}</p>}
      {actions.length > 0 && (
        <fetcher.Form method="post" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="appointment_id" value={a.id} />
          <Input name="note" maxLength={500} placeholder={t('portal.bookings.note')} aria-label={t('portal.bookings.note')} className="max-w-xs" />
          {actions.map((action, i) => (
            <Button key={action} type="submit" name="action" value={action} size="sm" variant={i === 0 ? 'primary' : 'ghost'} disabled={busy}>
              {t(`portal.bookings.${action}` as MessageKey)}
            </Button>
          ))}
        </fetcher.Form>
      )}
    </Card>
  )
}
