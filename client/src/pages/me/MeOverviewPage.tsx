import { data, useFetcher } from 'react-router'
import type { Route } from './+types/MeOverviewPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import {
  createPrescription,
  listActivePrescriptions,
  listDoseLogsBetween,
  listMedications,
  logDose,
} from '@/features/prescriptions/prescriptions.server'
import { UNITS, prescriptionInput } from '@/features/prescriptions/prescriptions'
import { useAuth } from '@/features/auth/useAuth'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import type { DoseLog, Prescription } from '@/types/database'
import { zonedDateString, zonedDayRange } from '@/utils/time'
import { formResult } from '@/utils/formResult'
import { Button } from '@/components/ui/Button'
import { Alert, Badge, Card, EmptyState, PageHeader, SectionTitle, type BadgeTone } from '@/components/ui/Card'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { buttonClasses } from '@/components/ui/styles'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'me.title')

export async function loader({ url, context }: Route.LoaderArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const now = new Date()
  const { start, end } = zonedDayRange(now)

  const [prescriptions, todayLogs, medications] = await Promise.all([
    listActivePrescriptions(supabase, user.id),
    listDoseLogsBetween(supabase, user.id, start, end),
    listMedications(supabase),
  ])
  return { prescriptions, todayLogs, medications, today: zonedDateString(now) }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const form = await request.formData()
  const intent = form.get('intent')

  if (intent === 'log-dose') {
    const prescriptionId = String(form.get('prescription_id') ?? '')
    const status = form.get('status') === 'skipped' ? 'skipped' : 'taken'
    await logDose(supabase, user.id, prescriptionId, status)
    return { intent: 'log-dose', ok: true } satisfies MeActionResult
  }

  if (intent === 'add-prescription') {
    const parsed = prescriptionInput.safeParse(Object.fromEntries(form))
    if (!parsed.success) {
      const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))]
      return data<MeActionResult>({ intent: 'add-prescription', ok: false, invalidFields: fields }, { status: 400 })
    }
    await createPrescription(supabase, user.id, parsed.data)
    return { intent: 'add-prescription', ok: true } satisfies MeActionResult
  }

  return data<MeActionResult>({ intent: 'unknown', ok: false }, { status: 400 })
}

type MeActionResult = { intent: string; ok: boolean; invalidFields?: string[] }

const DOSE_STATUS: Record<DoseLog['status'], { key: MessageKey; tone: BadgeTone }> = {
  taken: { key: 'me.dose.taken', tone: 'success' },
  skipped: { key: 'me.dose.skipped', tone: 'warning' },
  missed: { key: 'me.dose.missed', tone: 'error' },
}

export default function MeOverviewPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useI18n()
  const { user } = useAuth()
  const { prescriptions, todayLogs, medications, today } = loaderData

  return (
    <div className="space-y-8">
      <PageHeader title={t('me.title')} description={user?.email ? t('me.hello', { email: user.email }) : undefined} />

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle>{t('me.prescriptions.title')}</SectionTitle>
        </div>

        <AddPrescription medications={medications} today={today} actionData={actionData} />

        {prescriptions.length === 0 ? (
          <EmptyState title={t('me.prescriptions.empty')} />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {prescriptions.map((prescription) => (
              <PrescriptionItem
                key={prescription.id}
                prescription={prescription}
                todayLog={todayLogs.find((log) => log.prescription_id === prescription.id)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function PrescriptionItem({ prescription, todayLog }: { prescription: Prescription; todayLog?: DoseLog }) {
  const { t, date } = useI18n()
  const fetcher = useFetcher()
  const status = todayLog ? DOSE_STATUS[todayLog.status] : null
  const unitKey = `me.unit.${prescription.unit}` as MessageKey

  return (
    <Card as="li" className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg">{prescription.medication_name}</h3>
          <p className="text-sm text-ink-2">
            {prescription.dosage} {t(unitKey)} · {prescription.frequency}
          </p>
        </div>
        <Badge tone={status?.tone ?? 'neutral'}>{t(status?.key ?? 'me.dose.none')}</Badge>
      </div>

      <p className="text-xs text-ink-3">
        {t('me.prescriptions.since', { date: date(`${prescription.start_date}T12:00:00`) })}
        {prescription.end_date && ` · ${t('me.prescriptions.until', { date: date(`${prescription.end_date}T12:00:00`) })}`}
      </p>

      {!todayLog && (
        <fetcher.Form method="post" className="flex flex-wrap gap-2">
          <input type="hidden" name="intent" value="log-dose" />
          <input type="hidden" name="prescription_id" value={prescription.id} />
          <Button type="submit" name="status" value="taken" size="sm" disabled={fetcher.state !== 'idle'}>
            {t('me.dose.markTaken')}
          </Button>
          <Button type="submit" name="status" value="skipped" size="sm" variant="ghost" disabled={fetcher.state !== 'idle'}>
            {t('me.dose.markSkipped')}
          </Button>
        </fetcher.Form>
      )}
    </Card>
  )
}

function AddPrescription({
  medications,
  today,
  actionData,
}: {
  medications: { id: string; name: string }[]
  today: string
  actionData?: MeActionResult
}) {
  const { t } = useI18n()
  const fetcher = useFetcher<MeActionResult>()
  const result = formResult(fetcher.data, actionData, 'add-prescription')
  const invalid = new Set(result?.invalidFields ?? [])
  const added = result?.ok === true
  const busy = fetcher.state !== 'idle'
  const err = (field: string) => (invalid.has(field) ? t('common.error.invalid') : null)

  return (
    <details className="group rounded-xl border border-line bg-surface-1" open={result !== undefined}>
      <summary className={buttonClasses({ variant: 'outline', className: 'm-3 cursor-pointer list-none' })}>
        {t('me.prescriptions.add')}
      </summary>
      <fetcher.Form method="post" className="grid gap-4 border-t border-line p-5 sm:grid-cols-2" key={added ? 'reset' : 'form'}>
        <input type="hidden" name="intent" value="add-prescription" />
        {added && (
          <Alert tone="success" className="sm:col-span-2">
            {t('me.form.added')}
          </Alert>
        )}
        <Field label={t('me.form.medication')} htmlFor="medication_id" error={err('medication_id')} className="sm:col-span-2">
          <Select id="medication_id" name="medication_id" required defaultValue="" aria-invalid={invalid.has('medication_id')}>
            <option value="" disabled>
              {t('me.form.chooseMedication')}
            </option>
            {medications.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('me.form.dosage')} htmlFor="dosage" error={err('dosage')}>
          <Input id="dosage" name="dosage" required maxLength={50} aria-invalid={invalid.has('dosage')} />
        </Field>
        <Field label={t('me.form.unit')} htmlFor="unit">
          <Select id="unit" name="unit" defaultValue="mg">
            {UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {t(`me.unit.${unit}` as MessageKey)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('me.form.frequency')} htmlFor="frequency" error={err('frequency')}>
          <Input id="frequency" name="frequency" required maxLength={100} placeholder={t('me.form.frequencyPlaceholder')} />
        </Field>
        <Field label={t('me.form.perDay')} htmlFor="frequency_per_day" error={err('frequency_per_day')}>
          <Input id="frequency_per_day" name="frequency_per_day" type="number" min={1} max={12} defaultValue={1} required />
        </Field>
        <Field label={t('me.form.startDate')} htmlFor="start_date" error={err('start_date')}>
          <Input id="start_date" name="start_date" type="date" defaultValue={today} required />
        </Field>
        <Field label={t('me.form.endDate')} htmlFor="end_date" optional error={err('end_date')}>
          <Input id="end_date" name="end_date" type="date" />
        </Field>
        <Field label={t('me.form.notes')} htmlFor="notes" optional className="sm:col-span-2">
          <Textarea id="notes" name="notes" rows={2} maxLength={500} />
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={busy}>
            {busy ? t('common.saving') : t('common.save')}
          </Button>
        </div>
      </fetcher.Form>
    </details>
  )
}
