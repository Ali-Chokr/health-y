import { Form, Link, data } from 'react-router'
import type { Route } from './+types/OrdersPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import { listPrescriptions } from '@/features/prescriptions/prescriptions.server'
import {
  cancelOrder,
  cancelRequest,
  listMyRequestsAndOrders,
  listPartners,
  placeOrder,
  requestRenewal,
  type MyOrder,
  type MyRequest,
  type PartnerChoice,
  type RequestError,
} from '@/features/orders/orders.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import type { Prescription } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Alert, Badge, Card, EmptyState, SectionTitle } from '@/components/ui/Card'
import { Field, Select, Textarea } from '@/components/ui/Field'
import { linkClasses } from '@/components/ui/styles'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'orders.title')

export async function loader({ url, context }: Route.LoaderArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const [prescriptions, pharmacies, clinics, history] = await Promise.all([
    listPrescriptions(supabase, user.id),
    listPartners(supabase, 'pharmacies'),
    listPartners(supabase, 'clinics'),
    listMyRequestsAndOrders(supabase, user.id),
  ])
  const providerNames = Object.fromEntries([...pharmacies, ...clinics].map((p) => [p.id, p.name]))
  return {
    confirmed: prescriptions.filter((p) => p.is_active && p.source === 'partner_confirmed'),
    pharmacies,
    providerNames,
    ...history,
  }
}

type Result = { intent: string; ok: boolean; error?: RequestError }

export async function action({ request, url, context }: Route.ActionArgs) {
  requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const form = await request.formData()
  const intent = String(form.get('intent') ?? '')
  const prescriptionId = String(form.get('prescription_id') ?? '')
  const fail = (error: RequestError) => data<Result>({ intent, ok: false, error }, { status: 400 })

  if (intent === 'renew') {
    const providerId = String(form.get('provider_id') ?? '') || undefined
    const result = await requestRenewal(supabase, prescriptionId, providerId)
    return result.ok ? ({ intent, ok: true } satisfies Result) : fail(result.error)
  }
  if (intent === 'order') {
    const fulfilment = form.get('fulfilment') === 'delivery' ? 'delivery' : 'pickup'
    const result = await placeOrder(supabase, {
      prescriptionId,
      pharmacyId: String(form.get('pharmacy_id') ?? ''),
      fulfilment,
      address: String(form.get('address') ?? '').trim(),
    })
    return result.ok ? ({ intent, ok: true } satisfies Result) : fail(result.error)
  }
  if (intent === 'cancel') {
    await cancelOrder(supabase, String(form.get('order_id') ?? ''))
    return { intent, ok: true } satisfies Result
  }
  if (intent === 'cancel-request') {
    const kind = form.get('kind') === 'confirmation' ? 'confirmation' : 'renewal'
    const result = await cancelRequest(supabase, kind, String(form.get('request_id') ?? ''))
    return result.ok ? ({ intent, ok: true } satisfies Result) : fail(result.error)
  }
  return fail('generic')
}

const REQUEST_TONE: Record<string, 'success' | 'warning' | 'error' | 'neutral'> = {
  pending: 'warning',
  confirmed: 'success',
  renewed: 'success',
  appointment_needed: 'warning',
  rejected: 'error',
  declined: 'error',
  cancelled: 'neutral',
}

export default function OrdersPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useI18n()
  const { confirmed, pharmacies, providerNames, requests, orders } = loaderData
  const errorKey: Record<RequestError, MessageKey> = {
    duplicate: 'orders.error.duplicate',
    noDelivery: 'orders.error.noDelivery',
    address: 'orders.error.address',
    generic: 'orders.error.generic',
  }

  return (
    <div className="space-y-6">
      <p className="text-ink-2">{t('orders.lead')}</p>
      {actionData?.ok && actionData.intent === 'renew' && <Alert tone="success">{t('orders.sent.renewal')}</Alert>}
      {actionData?.ok && actionData.intent === 'order' && <Alert tone="success">{t('orders.sent.order')}</Alert>}
      {actionData?.ok && actionData.intent === 'cancel-request' && <Alert tone="success">{t('orders.requestCancelled')}</Alert>}
      {actionData && !actionData.ok && actionData.error && <Alert tone="error">{t(errorKey[actionData.error])}</Alert>}

      <section className="space-y-3">
        <SectionTitle>{t('orders.confirmedRx')}</SectionTitle>
        {confirmed.length === 0 ? (
          <EmptyState title={t('orders.noConfirmed')}>
            <Link to="/me/prescriptions" className={linkClasses}>
              {t('orders.noConfirmedHint')}
            </Link>
          </EmptyState>
        ) : (
          <ul className="space-y-4">
            {confirmed.map((rx) => (
              <ConfirmedPrescription key={rx.id} prescription={rx} prescriber={providerNames[rx.prescriber_provider_id ?? ''] ?? ''} pharmacies={pharmacies} />
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <SectionTitle>{t('orders.myOrders')}</SectionTitle>
        {orders.length === 0 ? <EmptyState title={t('orders.none')} /> : <OrderList orders={orders} />}
      </section>

      <section className="space-y-3">
        <SectionTitle>{t('orders.requests')}</SectionTitle>
        {requests.length === 0 ? <EmptyState title={t('orders.none')} /> : <RequestList requests={requests} />}
      </section>
    </div>
  )
}

function ConfirmedPrescription({ prescription: rx, prescriber, pharmacies }: { prescription: Prescription; prescriber: string; pharmacies: PartnerChoice[] }) {
  const { t, date } = useI18n()
  return (
    <Card as="li" className="space-y-4">
      <div>
        <h3 className="font-display text-lg">{rx.medication_name}</h3>
        <p className="text-sm text-ink-2">
          {rx.dosage} {t(`me.unit.${rx.unit}` as MessageKey)}
          {rx.supply_end_date && ` · ${t('me.prescriptions.supplyUntil', { date: date(`${rx.supply_end_date}T12:00:00`) })}`}
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Form method="post">
          <input type="hidden" name="intent" value="renew" />
          <input type="hidden" name="prescription_id" value={rx.id} />
          <Button type="submit" variant="outline">
            {t('orders.renew', { provider: prescriber })}
          </Button>
        </Form>
        {pharmacies.length > 0 && (
          <Form method="post" className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="intent" value="renew" />
            <input type="hidden" name="prescription_id" value={rx.id} />
            <Field label={t('orders.renewPharmacy')} htmlFor={`renew-pharmacy-${rx.id}`}>
              <Select id={`renew-pharmacy-${rx.id}`} name="provider_id">
                {pharmacies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" variant="ghost">
              {t('orders.renewPharmacySubmit')}
            </Button>
          </Form>
        )}
      </div>

      <details className="rounded-lg border border-line p-4">
        <summary className="cursor-pointer font-medium">{t('orders.order')}</summary>
        {pharmacies.length === 0 ? (
          <p className="mt-3 text-sm text-ink-3">{t('orders.noPharmacy')}</p>
        ) : (
          <Form method="post" className="mt-3 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="intent" value="order" />
            <input type="hidden" name="prescription_id" value={rx.id} />
            <Field label={t('orders.pharmacy')} htmlFor={`pharmacy-${rx.id}`}>
              <Select id={`pharmacy-${rx.id}`} name="pharmacy_id">
                {pharmacies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.offers_delivery ? ' 🚚' : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <fieldset className="space-y-1">
              <legend className="text-sm font-medium">{t('orders.fulfilment')}</legend>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="fulfilment" value="pickup" defaultChecked className="accent-accent" /> {t('orders.pickup')}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="fulfilment" value="delivery" className="accent-accent" /> {t('orders.delivery')}
              </label>
            </fieldset>
            <Field label={t('orders.address')} htmlFor={`address-${rx.id}`} optional hint={t('orders.addressHint')} className="sm:col-span-2">
              <Textarea id={`address-${rx.id}`} name="address" rows={2} maxLength={300} autoComplete="street-address" />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit">{t('orders.submit')}</Button>
            </div>
          </Form>
        )}
      </details>
    </Card>
  )
}

function OrderList({ orders }: { orders: MyOrder[] }) {
  const { t, dateTime } = useI18n()
  return (
    <ul className="space-y-2">
      {orders.map((order) => (
        <Card as="li" key={order.id} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">{order.prescription?.medication_name}</p>
            <p className="text-sm text-ink-2">
              {order.pharmacy?.name} · {t(order.fulfilment === 'delivery' ? 'orders.delivery' : 'orders.pickup')}
            </p>
            {order.note && <p className="text-sm italic text-ink-2">« {order.note} »</p>}
            <p className="text-xs text-ink-3">{dateTime(order.created_at)}</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={order.status === 'completed' ? 'success' : order.status === 'rejected' ? 'error' : 'accent'}>
              {t(`order.status.${order.status}` as MessageKey)}
            </Badge>
            {(order.status === 'pending' || order.status === 'accepted') && (
              <Form method="post">
                <input type="hidden" name="intent" value="cancel" />
                <input type="hidden" name="order_id" value={order.id} />
                <Button type="submit" variant="ghost" size="sm">
                  {t('orders.cancel')}
                </Button>
              </Form>
            )}
          </div>
        </Card>
      ))}
    </ul>
  )
}

function RequestList({ requests }: { requests: MyRequest[] }) {
  const { t, dateTime } = useI18n()
  return (
    <ul className="space-y-2">
      {requests.map((r) => (
        <Card as="li" key={`${r.kind}-${r.id}`} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">
              {t(`orders.kind.${r.kind}` as MessageKey)} · {r.prescription?.medication_name}
            </p>
            <p className="text-sm text-ink-2">{r.provider?.name}</p>
            {r.note && <p className="text-sm italic text-ink-2">« {r.note} »</p>}
            <p className="text-xs text-ink-3">{dateTime(r.created_at)}</p>
          </div>
          <div className="flex items-center gap-2">
            {r.origin === 'automatic' && <Badge>{t('orders.automatic')}</Badge>}
            <Badge tone={REQUEST_TONE[r.status] ?? 'neutral'}>{t(`request.status.${r.status}` as MessageKey)}</Badge>
            {r.status === 'pending' && (
              <Form method="post">
                <input type="hidden" name="intent" value="cancel-request" />
                <input type="hidden" name="kind" value={r.kind} />
                <input type="hidden" name="request_id" value={r.id} />
                <Button type="submit" variant="ghost" size="sm">
                  {t('orders.cancelRequest')}
                </Button>
              </Form>
            )}
          </div>
        </Card>
      ))}
    </ul>
  )
}
