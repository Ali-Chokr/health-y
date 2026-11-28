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
import { groupByMedication, type MedicationDay } from '@/features/prescriptions/doses'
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
  const { t, date, intlLocale } = i18n
  const { schedule, adherence, runningLow, notifications, hasPrescriptions } = loaderData
  const days = groupByMedication(schedule, intlLocale)
  const allDone = days.length > 0 && days.every((day) => day.current === null)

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
            <>
              {allDone && <p className="text-sm font-medium text-success">✓ {t('me.today.everythingDone')}</p>}
              <ul className="divide-y divide-line">
                {days.map((day) => (
                  <MedicationToday key={day.prescriptionId} day={day} />
                ))}
              </ul>
            </>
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

const DOT: Record<DoseSlot['status'], string> = {
  taken: 'bg-success',
  skipped: 'bg-warning',
  missed: 'bg-error',
  due: 'bg-accent',
  pending: 'border border-ink-3',
}

/**
 * One medication today: the dose to act on now (later ones wait until it's logged), a dot per
 * dose for the day's progress, and every dose behind "Voir les prises d'aujourd'hui".
 */
function MedicationToday({ day }: { day: MedicationDay }) {
  const { t, tp, time } = useI18n()
  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-ink-1">{day.medicationName}</h3>
          <p className="text-xs text-ink-3">
            {day.dosage} {t(`me.unit.${day.unit}` as MessageKey)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex gap-1" aria-hidden="true">
            {day.doses.map((dose) => (
              <span
                key={dose.scheduled_for}
                title={`${time(dose.scheduled_for)} · ${t(`me.dose.status.${dose.status}` as MessageKey)}`}
                className={`h-2.5 w-2.5 rounded-full ${DOT[dose.status]}`}
              />
            ))}
          </span>
          <span className="text-xs text-ink-2">{t('me.today.progress', { logged: day.logged, total: day.doses.length })}</span>
        </div>
      </div>

      {day.current ? (
        <DoseRow slot={day.current} current />
      ) : (
        <p className="text-sm font-medium text-success">✓ {t('me.today.allDone')}</p>
      )}
      {day.missedEarlier > 0 && <p className="text-xs font-medium text-error">{tp('me.today.missedEarlier', day.missedEarlier)}</p>}

      {day.doses.length > 1 && (
        <details>
          <summary className="cursor-pointer text-sm text-accent-strong">{tp('me.today.allDoses', day.doses.length)}</summary>
          <ul className="mt-2 divide-y divide-line rounded-lg bg-surface-2 px-3">
            {day.doses.map((dose) => (
              <DoseRow key={dose.scheduled_for} slot={dose} />
            ))}
          </ul>
        </details>
      )}
    </li>
  )
}

/** A dose's time and status, with the buttons to log it (or change what was logged). */
function DoseRow({ slot, current = false }: { slot: DoseSlot; current?: boolean }) {
  const { t, time } = useI18n()
  const fetcher = useFetcher<{ intent: string; ok: boolean }>()
  const busy = fetcher.state !== 'idle'
  const logged = slot.status === 'taken' || slot.status === 'skipped'
  const failed = fetcher.state === 'idle' && fetcher.data?.ok === false
  const Tag = current ? 'div' : 'li'

  return (
    <Tag
      className={`flex flex-wrap items-center justify-between gap-3 ${current ? 'rounded-lg border border-line bg-surface-0 px-3 py-2.5' : 'py-2.5'}`}
    >
      <div className="flex items-center gap-3">
        <span className={current ? 'font-mono text-lg font-semibold text-ink-1' : 'w-16 font-mono text-sm text-ink-2'}>{time(slot.scheduled_for)}</span>
        <Badge tone={STATUS_TONE[slot.status]}>{t(`me.dose.status.${slot.status}` as MessageKey)}</Badge>
      </div>
      <fetcher.Form method="post" className="flex gap-1">
        <input type="hidden" name="prescription_id" value={slot.prescription_id} />
        <input type="hidden" name="scheduled_for" value={slot.scheduled_for} />
        {slot.status !== 'taken' && (
          <Button type="submit" name="status" value="taken" size="sm" variant={current && !logged ? 'primary' : 'ghost'} disabled={busy}>
            {t(slot.status === 'missed' ? 'me.dose.tookLate' : 'me.dose.markTaken')}
          </Button>
        )}
        {slot.status !== 'skipped' && (
          <Button type="submit" name="status" value="skipped" size="sm" variant="ghost" disabled={busy}>
            {t('me.dose.markSkipped')}
          </Button>
        )}
      </fetcher.Form>
      {failed && (
        <p role="alert" className="w-full text-right text-xs font-medium text-error">
          {t('me.dose.error')}
        </p>
      )}
    </Tag>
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
