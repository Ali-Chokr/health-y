import { Form, Link, data, useNavigation } from 'react-router'
import type { Route } from './+types/PrescriptionsPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import { createPrescription, listMedicationChoices, listPrescriptions } from '@/features/prescriptions/prescriptions.server'
import { invalidFields, prescriptionFormValues, prescriptionInput, shortTime } from '@/features/prescriptions/prescriptions'
import { PrescriptionForm } from '@/features/prescriptions/PrescriptionForm'
import {
  cancelRequest,
  listConfirmationStatus,
  listPartners,
  requestConfirmation,
  type ConfirmationStatus,
  type PartnerChoice,
  type RequestError,
} from '@/features/orders/orders.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import type { Prescription } from '@/types/database'
import { zonedDateString } from '@/utils/time'
import { Button } from '@/components/ui/Button'
import { Alert, Badge, Card, EmptyState, SectionTitle } from '@/components/ui/Card'
import { Field, Select } from '@/components/ui/Field'
import { buttonClasses, linkClasses } from '@/components/ui/styles'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'me.prescriptions.title')

export async function loader({ url, context }: Route.LoaderArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const [prescriptions, medications, clinics] = await Promise.all([
    listPrescriptions(supabase, user.id),
    listMedicationChoices(supabase),
    listPartners(supabase, 'clinics'),
  ])
  const confirmations = await listConfirmationStatus(
    supabase,
    prescriptions.filter((p) => p.is_active),
  )
  return { prescriptions, medications, clinics, confirmations, today: zonedDateString(new Date()) }
}

type ActionResult = { invalid: string[]; added?: true; confirmSent?: true; confirmCancelled?: true; confirmError?: RequestError }
const reply = (result: ActionResult) => result

export async function action({ request, url, context }: Route.ActionArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const form = await request.formData()

  if (form.get('intent') === 'request-confirmation') {
    const result = await requestConfirmation(supabase, String(form.get('prescription_id') ?? ''), String(form.get('provider_id') ?? ''))
    return result.ok ? reply({ invalid: [], confirmSent: true }) : data(reply({ invalid: [], confirmError: result.error }), { status: 400 })
  }

  if (form.get('intent') === 'cancel-confirmation') {
    const result = await cancelRequest(supabase, 'confirmation', String(form.get('request_id') ?? ''))
    return result.ok ? reply({ invalid: [], confirmCancelled: true }) : data(reply({ invalid: [], confirmError: result.error }), { status: 400 })
  }

  const parsed = prescriptionInput.safeParse(prescriptionFormValues(form))
  if (!parsed.success) return data(reply({ invalid: invalidFields(parsed.error) }), { status: 400 })
  await createPrescription(supabase, user.id, parsed.data)
  return reply({ invalid: [], added: true })
}

export default function PrescriptionsPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useI18n()
  const navigation = useNavigation()
  const { prescriptions, medications, clinics, confirmations, today } = loaderData
  const active = prescriptions.filter((p) => p.is_active)
  const ended = prescriptions.filter((p) => !p.is_active)
  const added = actionData?.added === true
  const adding = navigation.state === 'submitting' && navigation.formData?.get('intent') === 'create'

  return (
    <div className="space-y-6">
      {added && <Alert tone="success">{t('me.prescriptions.saved')}</Alert>}
      {actionData?.confirmSent && <Alert tone="success">{t('rx.confirm.sent')}</Alert>}
      {actionData?.confirmCancelled && <Alert tone="success">{t('orders.requestCancelled')}</Alert>}
      {actionData?.confirmError && (
        <Alert tone="error">{t(actionData.confirmError === 'duplicate' ? 'orders.error.duplicate' : 'orders.error.generic')}</Alert>
      )}

      <details className="rounded-xl border border-line bg-surface-1 p-5" open={prescriptions.length === 0 || Boolean(actionData?.invalid.length)}>
        <summary className="cursor-pointer font-semibold">{t('me.prescriptions.add')}</summary>
        <div className="mt-4">
          <PrescriptionForm
            key={added ? `added-${prescriptions.length}` : 'form'}
            medications={medications}
            today={today}
            invalid={actionData?.invalid}
            submitting={adding}
          />
        </div>
      </details>

      <section className="space-y-3">
        <SectionTitle>{t('me.prescriptions.active')}</SectionTitle>
        {active.length === 0 ? (
          <EmptyState title={t('me.prescriptions.empty')} />
        ) : (
          <PrescriptionList items={active} confirmations={confirmations} clinics={clinics} />
        )}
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

function PrescriptionList({
  items,
  confirmations,
  clinics = [],
}: {
  items: Prescription[]
  confirmations?: Record<string, ConfirmationStatus>
  clinics?: PartnerChoice[]
}) {
  const { t, date } = useI18n()
  const day = (value: string) => date(`${value}T12:00:00`)
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {items.map((p) => (
        <Card as="li" key={p.id} className="space-y-3">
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
          {confirmations?.[p.id] && <Confirmation prescriptionId={p.id} status={confirmations[p.id]!} clinics={clinics} />}
          <Link to={`/me/prescriptions/${p.id}`} className={`${linkClasses} inline-block text-sm`}>
            {t('me.prescriptions.edit')}
          </Link>
        </Card>
      ))}
    </ul>
  )
}

/** Confirmed, waiting, or a "Get it confirmed" button that opens the clinic choice in place. */
function Confirmation({ prescriptionId, status, clinics }: { prescriptionId: string; status: ConfirmationStatus; clinics: PartnerChoice[] }) {
  const { t } = useI18n()
  const navigation = useNavigation()
  const sending = navigation.state === 'submitting' && navigation.formData?.get('prescription_id') === prescriptionId

  if (status.state === 'confirmed') {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone="success">✓ {t('rx.list.confirmed')}</Badge>
        <span className="text-ink-2">{status.provider.name}</span>
      </p>
    )
  }
  if (status.state === 'pending') {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone="warning">{t('rx.list.pending')}</Badge>
        <span className="text-ink-2">{status.provider.name}</span>
        <Form method="post">
          <input type="hidden" name="intent" value="cancel-confirmation" />
          <input type="hidden" name="request_id" value={status.requestId} />
          <Button type="submit" variant="ghost" size="sm">
            {t('orders.cancelRequest')}
          </Button>
        </Form>
      </div>
    )
  }

  return (
    <details className="group">
      <summary className={buttonClasses({ size: 'sm', className: 'cursor-pointer list-none [&::-webkit-details-marker]:hidden' })}>
        ✓ {t('rx.list.confirm')}
      </summary>
      <div className="mt-3 space-y-3 rounded-lg bg-surface-2 p-3 text-sm">
        <p className="text-ink-2">{t('rx.confirm.why')}</p>
        {clinics.length === 0 ? (
          <p className="text-ink-3">{t('rx.confirm.none')}</p>
        ) : (
          <Form method="post" className="space-y-3">
            <input type="hidden" name="intent" value="request-confirmation" />
            <input type="hidden" name="prescription_id" value={prescriptionId} />
            <Field label={t('rx.confirm.choose')} htmlFor={`clinic-${prescriptionId}`}>
              <Select id={`clinic-${prescriptionId}`} name="provider_id" required>
                {clinics.map((clinic) => (
                  <option key={clinic.id} value={clinic.id}>
                    {clinic.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" size="sm" disabled={sending}>
              {sending ? t('common.sending') : t('rx.confirm.submit')}
            </Button>
            <p className="text-xs text-ink-3">{t('rx.confirm.shared')}</p>
          </Form>
        )}
      </div>
    </details>
  )
}
