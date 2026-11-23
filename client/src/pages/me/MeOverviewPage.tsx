import { Link, data, useFetcher } from 'react-router'
import type { Route } from './+types/MeOverviewPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import {
  adherenceRate,
  getAdherence,
  getDoseSchedule,
  listPrescriptions,
  logDose,
  type DoseSlot,
} from '@/features/prescriptions/prescriptions.server'
import { listNotifications } from '@/features/me/me.server'
import { describeNotification } from '@/features/notifications/notifications'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { zonedDateString } from '@/utils/time'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Alert, Badge, Card, EmptyState, SectionTitle, type BadgeTone } from '@/components/ui/Card'
import { linkClasses } from '@/components/ui/styles'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'me.title')

export async function loader({ url, context }: Route.LoaderArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const today = zonedDateString(new Date())
  const inAWeek = zonedDateString(new Date(Date.now() + 7 * 86_400_000))

  const [schedule, week, month, prescriptions, notifications] = await Promise.all([
    getDoseSchedule(supabase),
    getAdherence(supabase, 7),
    getAdherence(supabase, 30),
    listPrescriptions(supabase, user.id),
    listNotifications(supabase, 3),
  ])
  const runningLow = prescriptions.filter(
    (p) => p.is_active && p.supply_end_date !== null && p.supply_end_date >= today && p.supply_end_date <= inAWeek,
  )
  return {
    schedule,
    adherence: { week: adherenceRate(week), month: adherenceRate(month) },
    runningLow,
    notifications,
    hasPrescriptions: prescriptions.some((p) => p.is_active),
  }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  requireUser({ url, context })
  const form = await request.formData()
  const status = form.get('status') === 'skipped' ? 'skipped' : 'taken'
  try {
    await logDose(context.get(supabaseContext), String(form.get('prescription_id') ?? ''), String(form.get('scheduled_for') ?? ''), status)
    return { intent: 'log-dose', ok: true }
  } catch {
    return data({ intent: 'log-dose', ok: false }, { status: 400 })
  }
}

const STATUS_TONE: Record<DoseSlot['status'], BadgeTone> = {
  taken: 'success',
  skipped: 'warning',
  missed: 'error',
  due: 'accent',
  pending: 'neutral',
}

export default function MeOverviewPage({ loaderData }: Route.ComponentProps) {
  const i18n = useI18n()
  const { t, date } = i18n
  const { schedule, adherence, runningLow, notifications, hasPrescriptions } = loaderData

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-6">
        <Card className="space-y-4">
          <SectionTitle>{t('me.today.title')}</SectionTitle>
          {schedule.length === 0 ? (
            <EmptyState title={t('me.today.empty')}>
              {!hasPrescriptions && (
                <ButtonLink to="/me/prescriptions" variant="outline" size="sm" className="mt-2">
                  {t('me.prescriptions.add')}
                </ButtonLink>
              )}
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {schedule.map((slot) => (
                <DoseRow key={`${slot.prescription_id}-${slot.scheduled_for}`} slot={slot} />
              ))}
            </ul>
          )}
        </Card>

        {runningLow.length > 0 && (
          <Card className="space-y-3">
            <SectionTitle>{t('me.alerts.title')}</SectionTitle>
            {runningLow.map((p) => (
              <Alert key={p.id} tone="warning">
                {t('me.alerts.supply', { medication: p.medication_name, date: date(`${p.supply_end_date}T12:00:00`) })}{' '}
                <Link to="/me/orders" className={linkClasses}>
                  {t('me.alerts.renew')}
                </Link>
              </Alert>
            ))}
          </Card>
        )}
      </div>

      <aside className="space-y-6">
        <Card className="space-y-4">
          <SectionTitle>{t('me.adherence.title')}</SectionTitle>
          <AdherenceLine label="me.adherence.period7" value={adherence.week} />
          <AdherenceLine label="me.adherence.period30" value={adherence.month} />
        </Card>

        <Card className="space-y-3">
          <SectionTitle>{t('me.notifications.latest')}</SectionTitle>
          {notifications.length === 0 ? (
            <p className="text-sm text-ink-2">{t('me.notifications.empty')}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {notifications.map((n) => {
                const { text, href } = describeNotification(n, i18n)
                return (
                  <li key={n.id}>
                    <Link to={href} className={n.read_at ? 'text-ink-2 hover:underline' : 'font-medium hover:underline'}>
                      {text}
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
          <Link to="/me/notifications" className={`${linkClasses} text-sm`}>
            {t('common.seeAll')}
          </Link>
        </Card>
      </aside>
    </div>
  )
}

function DoseRow({ slot }: { slot: DoseSlot }) {
  const { t, time } = useI18n()
  const fetcher = useFetcher<{ intent: string; ok: boolean }>()
  const busy = fetcher.state !== 'idle'
  const logged = slot.status === 'taken' || slot.status === 'skipped'
  const failed = fetcher.state === 'idle' && fetcher.data?.ok === false

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <span className="w-16 font-mono text-sm text-ink-2">{time(slot.scheduled_for)}</span>
        <div>
          <p className="font-medium">{slot.medication_name}</p>
          <p className="text-xs text-ink-3">
            {slot.dosage} {t(`me.unit.${slot.unit}` as MessageKey)}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={STATUS_TONE[slot.status]}>{t(`me.dose.status.${slot.status}` as MessageKey)}</Badge>
        <fetcher.Form method="post" className="flex gap-1">
          <input type="hidden" name="prescription_id" value={slot.prescription_id} />
          <input type="hidden" name="scheduled_for" value={slot.scheduled_for} />
          {slot.status !== 'taken' && (
            <Button type="submit" name="status" value="taken" size="sm" variant={logged ? 'ghost' : 'primary'} disabled={busy}>
              {t(slot.status === 'missed' ? 'me.dose.tookLate' : 'me.dose.markTaken')}
            </Button>
          )}
          {slot.status !== 'skipped' && (
            <Button type="submit" name="status" value="skipped" size="sm" variant="ghost" disabled={busy}>
              {t('me.dose.markSkipped')}
            </Button>
          )}
        </fetcher.Form>
      </div>
      {failed && (
        <p role="alert" className="w-full text-right text-xs font-medium text-error">
          {t('me.dose.error')}
        </p>
      )}
    </li>
  )
}

function AdherenceLine({ label, value }: { label: MessageKey; value: ReturnType<typeof adherenceRate> }) {
  const { t, number } = useI18n()
  return (
    <div className="space-y-1">
      <p className="text-xs uppercase tracking-wide text-ink-3">{t(label)}</p>
      {value.rate === null ? (
        <p className="text-sm text-ink-2">{t('me.adherence.none')}</p>
      ) : (
        <>
          <p className="font-display text-2xl">{t('me.adherence.rate', { rate: number(value.rate, { style: 'percent', maximumFractionDigits: 0 }) })}</p>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(value.rate * 100)}%` }} />
          </div>
          <p className="text-xs text-ink-3">{t('me.adherence.detail', { taken: value.taken, skipped: value.skipped, missed: value.missed })}</p>
        </>
      )}
    </div>
  )
}
