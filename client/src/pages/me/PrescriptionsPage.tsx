import { Link, data, useNavigation } from 'react-router'
import type { Route } from './+types/PrescriptionsPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import { createPrescription, listMedicationChoices, listPrescriptions } from '@/features/prescriptions/prescriptions.server'
import { invalidFields, prescriptionFormValues, prescriptionInput, shortTime } from '@/features/prescriptions/prescriptions'
import { PrescriptionForm } from '@/features/prescriptions/PrescriptionForm'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import type { Prescription } from '@/types/database'
import { zonedDateString } from '@/utils/time'
import { Alert, Card, EmptyState, SectionTitle } from '@/components/ui/Card'
import { linkClasses } from '@/components/ui/styles'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'me.prescriptions.title')

export async function loader({ url, context }: Route.LoaderArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const [prescriptions, medications] = await Promise.all([listPrescriptions(supabase, user.id), listMedicationChoices(supabase)])
  return { prescriptions, medications, today: zonedDateString(new Date()), added: url.searchParams.get('added') === '1' }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const user = requireUser({ url, context })
  const parsed = prescriptionInput.safeParse(prescriptionFormValues(await request.formData()))
  if (!parsed.success) return data({ invalid: invalidFields(parsed.error) }, { status: 400 })
  await createPrescription(context.get(supabaseContext), user.id, parsed.data)
  return { invalid: [] as string[], added: true }
}

export default function PrescriptionsPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useI18n()
  const navigation = useNavigation()
  const { prescriptions, medications, today } = loaderData
  const active = prescriptions.filter((p) => p.is_active)
  const ended = prescriptions.filter((p) => !p.is_active)
  const added = actionData && 'added' in actionData

  return (
    <div className="space-y-6">
      {added && <Alert tone="success">{t('me.prescriptions.saved')}</Alert>}

      <details className="rounded-xl border border-line bg-surface-1 p-5" open={prescriptions.length === 0 || Boolean(actionData?.invalid.length)}>
        <summary className="cursor-pointer font-semibold">{t('me.prescriptions.add')}</summary>
        <div className="mt-4">
          <PrescriptionForm
            key={added ? `added-${prescriptions.length}` : 'form'}
            medications={medications}
            today={today}
            invalid={actionData?.invalid}
            submitting={navigation.state === 'submitting'}
          />
        </div>
      </details>

      <section className="space-y-3">
        <SectionTitle>{t('me.prescriptions.active')}</SectionTitle>
        {active.length === 0 ? <EmptyState title={t('me.prescriptions.empty')} /> : <PrescriptionList items={active} />}
      </section>

      {ended.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>{t('me.prescriptions.ended')}</SectionTitle>
          <PrescriptionList items={ended} />
        </section>
      )}
    </div>
  )
}

function PrescriptionList({ items }: { items: Prescription[] }) {
  const { t, date } = useI18n()
  const day = (value: string) => date(`${value}T12:00:00`)
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {items.map((p) => (
        <Card as="li" key={p.id} className="space-y-2">
          <div>
            <h3 className="font-display text-lg">{p.medication_name}</h3>
            <p className="text-sm text-ink-2">
              {p.dosage} {t(`me.unit.${p.unit}` as MessageKey)}
            </p>
          </div>
          <p className="text-sm">{t('me.prescriptions.times', { times: p.dose_times.map(shortTime).join(', ') })}</p>
          <p className="text-xs text-ink-3">
            {t('me.prescriptions.since', { date: day(p.start_date) })}
            {p.end_date && ` · ${t('me.prescriptions.until', { date: day(p.end_date) })}`}
            {p.supply_end_date && ` · ${t('me.prescriptions.supplyUntil', { date: day(p.supply_end_date) })}`}
          </p>
          <Link to={`/me/prescriptions/${p.id}`} className={`${linkClasses} text-sm`}>
            {t('me.prescriptions.edit')}
          </Link>
        </Card>
      ))}
    </ul>
  )
}
