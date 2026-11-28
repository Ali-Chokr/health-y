import { Form, Link, data, redirect, useNavigation } from 'react-router'
import type { Route } from './+types/PrescriptionEditPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import {
  deletePrescription,
  endPrescription,
  getPrescription,
  listMedicationChoices,
  updatePrescription,
} from '@/features/prescriptions/prescriptions.server'
import { invalidFields, prescriptionFormValues, prescriptionInput } from '@/features/prescriptions/prescriptions'
import { PrescriptionForm } from '@/features/prescriptions/PrescriptionForm'
import { useI18n } from '@/i18n/context'
import { localeFromMatches } from '@/i18n/meta'
import { createTranslator } from '@/i18n/translator'
import { zonedDateString } from '@/utils/time'
import {
  cancelRequest,
  getConfirmationState,
  listPartners,
  requestConfirmation,
  setRenewalAlerts,
  type RequestError,
} from '@/features/orders/orders.server'
import { Button } from '@/components/ui/Button'
import { Alert, Badge, Card, SectionTitle } from '@/components/ui/Card'
import { Checkbox, Field, Select } from '@/components/ui/Field'
import { linkClasses } from '@/components/ui/styles'

export async function loader({ params, url, context }: Route.LoaderArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const [prescription, medications, clinics] = await Promise.all([
    getPrescription(supabase, user.id, params.id),
    listMedicationChoices(supabase),
    listPartners(supabase, 'clinics'),
  ])
  if (!prescription) throw data(null, { status: 404 })
  const confirmation = await getConfirmationState(supabase, user.id, prescription.id, prescription.prescriber_provider_id)
  return { prescription, medications, clinics, confirmation, today: zonedDateString(new Date()) }
}

export const meta: Route.MetaFunction = ({ data: page, matches }) => {
  const { t } = createTranslator(localeFromMatches(matches))
  return [{ title: `${page?.prescription.medication_name ?? t('me.prescriptions.title')} · ${t('app.name')}` }]
}

type EditResult = { invalid: string[]; notice?: 'rx.confirm.sent' | 'rx.alerts.enabled' | 'orders.requestCancelled'; error?: RequestError }

export async function action({ request, params, url, context }: Route.ActionArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const form = await request.formData()
  const intent = form.get('intent')

  if (intent === 'end') {
    await endPrescription(supabase, user.id, params.id, zonedDateString(new Date()))
    throw redirect('/me/prescriptions')
  }
  if (intent === 'request-confirmation') {
    const result = await requestConfirmation(supabase, params.id, String(form.get('provider_id') ?? ''))
    return result.ok ? ({ invalid: [], notice: 'rx.confirm.sent' } as EditResult) : data<EditResult>({ invalid: [], error: result.error }, { status: 400 })
  }
  if (intent === 'cancel-confirmation') {
    const result = await cancelRequest(supabase, 'confirmation', String(form.get('request_id') ?? ''))
    return result.ok
      ? ({ invalid: [], notice: 'orders.requestCancelled' } as EditResult)
      : data<EditResult>({ invalid: [], error: result.error }, { status: 400 })
  }
  if (intent === 'alerts-on' || intent === 'alerts-off') {
    await setRenewalAlerts(supabase, String(form.get('provider_id') ?? ''), intent === 'alerts-on')
    return { invalid: [], notice: intent === 'alerts-on' ? 'rx.alerts.enabled' : undefined } as EditResult
  }
  if (intent === 'delete') {
    if (form.get('confirm') !== 'yes') return data<EditResult>({ invalid: ['confirm'] }, { status: 400 })
    await deletePrescription(supabase, user.id, params.id)
    throw redirect('/me/prescriptions')
  }

  const parsed = prescriptionInput.safeParse(prescriptionFormValues(form))
  if (!parsed.success) return data<EditResult>({ invalid: invalidFields(parsed.error) }, { status: 400 })
  await updatePrescription(supabase, user.id, params.id, parsed.data)
  throw redirect('/me/prescriptions')
}

export default function PrescriptionEditPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t, date } = useI18n()
  const navigation = useNavigation()
  const { prescription, medications, clinics, confirmation, today } = loaderData
  const confirmed = prescription.source === 'partner_confirmed'

  return (
    <div className="space-y-6">
      <Link to="/me/prescriptions" className={`${linkClasses} text-sm`}>
        ← {t('me.prescriptions.title')}
      </Link>

      {actionData?.notice && <Alert tone="success">{t(actionData.notice)}</Alert>}
      {actionData?.error && (
        <Alert tone="error">{t(actionData.error === 'duplicate' ? 'orders.error.duplicate' : 'orders.error.generic')}</Alert>
      )}

      <Card className="space-y-3">
        <SectionTitle>{t('rx.confirm.title')}</SectionTitle>
        {confirmed && confirmation.prescriber ? (
          <>
            <p className="flex items-center gap-2">
              <Badge tone="success">✓</Badge>
              {t('rx.confirm.confirmedBy', {
                provider: confirmation.prescriber.name,
                date: prescription.confirmed_at ? date(prescription.confirmed_at) : '',
              })}
            </p>
            <Form method="post" className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="intent" value={confirmation.renewalAlerts ? 'alerts-off' : 'alerts-on'} />
              <input type="hidden" name="provider_id" value={confirmation.prescriber.id} />
              <span className="text-sm">{t('rx.alerts.label', { provider: confirmation.prescriber.name })}</span>
              <Button type="submit" variant="outline" size="sm" aria-pressed={confirmation.renewalAlerts}>
                {t(confirmation.renewalAlerts ? 'rx.alerts.off' : 'rx.alerts.on')}
              </Button>
            </Form>
            <p className="text-xs text-ink-3">{t('rx.unconfirmedOnEdit')}</p>
          </>
        ) : confirmation.pendingWith ? (
          <div className="flex flex-wrap items-center gap-3">
            <p>{t('rx.confirm.pending', { provider: confirmation.pendingWith.name })}</p>
            {confirmation.pendingRequestId && (
              <Form method="post">
                <input type="hidden" name="intent" value="cancel-confirmation" />
                <input type="hidden" name="request_id" value={confirmation.pendingRequestId} />
                <Button type="submit" variant="ghost" size="sm">
                  {t('orders.cancelRequest')}
                </Button>
              </Form>
            )}
          </div>
        ) : (
          <>
            <p className="text-sm text-ink-2">{t('rx.confirm.why')}</p>
            {clinics.length === 0 ? (
              <p className="text-sm text-ink-3">{t('rx.confirm.none')}</p>
            ) : (
              <Form method="post" className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="intent" value="request-confirmation" />
                <Field label={t('rx.confirm.choose')} htmlFor="provider_id">
                  <Select id="provider_id" name="provider_id" required>
                    {clinics.map((clinic) => (
                      <option key={clinic.id} value={clinic.id}>
                        {clinic.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Button type="submit" variant="outline">
                  {t('rx.confirm.submit')}
                </Button>
              </Form>
            )}
            <p className="text-xs text-ink-3">{t('rx.confirm.shared')}</p>
          </>
        )}
      </Card>

      <Card className="space-y-4">
        <SectionTitle>{prescription.medication_name}</SectionTitle>
        <PrescriptionForm
          medications={medications}
          today={today}
          prescription={prescription}
          invalid={actionData?.invalid}
          submitting={navigation.state === 'submitting'}
        />
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-4">
        {prescription.is_active && (
          <Form method="post">
            <input type="hidden" name="intent" value="end" />
            <Button type="submit" variant="outline">
              {t('me.prescriptions.endNow')}
            </Button>
          </Form>
        )}
        <Form method="post" className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="intent" value="delete" />
          <Checkbox name="confirm" value="yes" required label={t('me.prescriptions.deleteConfirm')} />
          <Button type="submit" variant="danger">
            {t('me.prescriptions.delete')}
          </Button>
        </Form>
      </Card>
    </div>
  )
}
