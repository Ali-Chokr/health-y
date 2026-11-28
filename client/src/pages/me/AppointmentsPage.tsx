import { Form, Link, useSearchParams } from 'react-router'
import type { Route } from './+types/AppointmentsPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import { cancelAppointment, listMyAppointments, type AppointmentStatus, type MyAppointment } from '@/features/booking/booking.server'
import { groupAppointments } from '@/features/booking/appointments'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Alert, Badge, Card, EmptyState, SectionTitle, type BadgeTone } from '@/components/ui/Card'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'me.tabs.appointments')

export async function loader({ url, context }: Route.LoaderArgs) {
  const user = requireUser({ url, context })
  const appointments = await listMyAppointments(context.get(supabaseContext), user.id)
  // Decided on the server so "upcoming" is the same in the browser.
  return { appointments, now: new Date().toISOString() }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  requireUser({ url, context })
  const form = await request.formData()
  await cancelAppointment(context.get(supabaseContext), String(form.get('appointment_id') ?? ''))
  return { cancelled: true }
}

const TONE: Record<AppointmentStatus, BadgeTone> = {
  requested: 'warning',
  confirmed: 'success',
  declined: 'error',
  cancelled_by_patient: 'neutral',
  cancelled_by_provider: 'error',
  completed: 'neutral',
}

export default function AppointmentsPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useI18n()
  const [searchParams] = useSearchParams()
  const { pending, upcoming, past } = groupAppointments(loaderData.appointments, loaderData.now)

  return (
    <div className="space-y-6">
      {searchParams.get('booked') === '1' && <Alert tone="success">{t('booking.booked')}</Alert>}
      {actionData?.cancelled && <Alert tone="success">{t('me.appointments.cancelled')}</Alert>}

      {pending.length > 0 && (
        <section className="space-y-3">
          <div className="space-y-1">
            <SectionTitle>{t('me.appointments.pending')}</SectionTitle>
            <p className="text-sm text-ink-2">{t('me.appointments.pendingHint')}</p>
          </div>
          <ul className="space-y-3">
            {pending.map((a) => (
              <AppointmentItem key={a.id} appointment={a} cancellable />
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <SectionTitle>{t('me.appointments.upcoming')}</SectionTitle>
        {upcoming.length === 0 && pending.length > 0 ? (
          <p className="text-sm text-ink-3">{t('me.appointments.noneConfirmed')}</p>
        ) : upcoming.length === 0 ? (
          <EmptyState title={t('me.appointments.empty')}>
            <p>{t('me.appointments.emptyHint')}</p>
            <ButtonLink to="/find?bookable=1" variant="outline" size="sm" className="mt-3">
              {t('find.filters.bookable')}
            </ButtonLink>
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {upcoming.map((a) => (
              <AppointmentItem key={a.id} appointment={a} cancellable />
            ))}
          </ul>
        )}
      </section>

      {past.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>{t('me.appointments.past')}</SectionTitle>
          <ul className="space-y-3">
            {past.map((a) => (
              <AppointmentItem key={a.id} appointment={a} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function AppointmentItem({ appointment: a, cancellable = false }: { appointment: MyAppointment; cancellable?: boolean }) {
  const { t, dateTime } = useI18n()
  return (
    <Card as="li" className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        {a.slot && <p className="font-semibold">{dateTime(a.slot.starts_at)}</p>}
        {a.provider && (
          <Link to={`/providers/${a.provider.id}`} className="hover:underline">
            {a.provider.name}
          </Link>
        )}
        {a.provider && <p className="text-sm text-ink-2">{a.provider.address}</p>}
        {a.reason && <p className="text-sm text-ink-2">{t('me.appointments.reason', { reason: a.reason })}</p>}
        {a.provider_note && <p className="text-sm italic text-ink-2">« {a.provider_note} »</p>}
      </div>
      <div className="flex flex-col items-end gap-2">
        <Badge tone={TONE[a.status]}>{t(`appointment.status.${a.status}` as MessageKey)}</Badge>
        {cancellable && (
          <Form method="post">
            <input type="hidden" name="appointment_id" value={a.id} />
            <Button type="submit" variant="ghost" size="sm">
              {t('me.appointments.cancel')}
            </Button>
          </Form>
        )}
      </div>
    </Card>
  )
}
