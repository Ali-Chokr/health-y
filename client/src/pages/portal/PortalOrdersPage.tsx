import { data, useFetcher } from 'react-router'
import type { Route } from './+types/PortalOrdersPage'
import { listPortalOrders, requireMember, updateOrder, type PortalOrder } from '@/features/portal/portal.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { Button } from '@/components/ui/Button'
import { Alert, Badge, Card, EmptyState, SectionTitle } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'portal.orders.title')

export async function loader({ params, url, context }: Route.LoaderArgs) {
  const { supabase } = await requireMember({ url, context, providerId: params.providerId })
  return { orders: await listPortalOrders(supabase, params.providerId) }
}

export async function action({ request, params, url, context }: Route.ActionArgs) {
  const { supabase } = await requireMember({ url, context, providerId: params.providerId })
  const form = await request.formData()
  try {
    await updateOrder(supabase, String(form.get('order_id') ?? ''), String(form.get('step') ?? ''), String(form.get('note') ?? '').trim().slice(0, 500))
    return { ok: true }
  } catch {
    return data({ ok: false }, { status: 400 })
  }
}

/** The next steps the database accepts for an order, by status and fulfilment. */
function nextSteps(order: PortalOrder): string[] {
  switch (order.status) {
    case 'pending':
      return ['accept', 'reject']
    case 'accepted':
      return [order.fulfilment === 'pickup' ? 'ready' : 'out_for_delivery']
    case 'ready_for_pickup':
    case 'out_for_delivery':
      return ['complete']
    default:
      return []
  }
}

export default function PortalOrdersPage({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  const active = loaderData.orders.filter((o) => nextSteps(o).length > 0)
  const done = loaderData.orders.filter((o) => nextSteps(o).length === 0)

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <SectionTitle>{t('portal.orders.active')}</SectionTitle>
        {active.length === 0 ? (
          <EmptyState title={t('portal.orders.none')} />
        ) : (
          <ul className="space-y-3">
            {active.map((o) => (
              <OrderItem key={o.id} order={o} />
            ))}
          </ul>
        )}
      </section>
      {done.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>{t('portal.orders.done')}</SectionTitle>
          <ul className="space-y-3">
            {done.map((o) => (
              <OrderItem key={o.id} order={o} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function OrderItem({ order: o }: { order: PortalOrder }) {
  const { t, dateTime } = useI18n()
  const fetcher = useFetcher<typeof action>()
  const steps = nextSteps(o)

  return (
    <Card as="li" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {o.medication_name} {o.dosage} {t(`me.unit.${o.unit}` as MessageKey)}
        </p>
        <Badge tone={o.status === 'completed' ? 'success' : o.status === 'rejected' || o.status === 'cancelled' ? 'neutral' : 'warning'}>
          {t(`order.status.${o.status}` as MessageKey)}
        </Badge>
      </div>
      <p className="text-sm">{t('portal.requests.patient', { name: o.patient_name || o.patient_email || '—' })}</p>
      <p className="text-sm text-ink-2">
        {o.fulfilment === 'delivery' && o.delivery_address
          ? t('portal.orders.fulfilment.delivery', { address: o.delivery_address })
          : t('portal.orders.fulfilment.pickup')}
      </p>
      {o.quantity && <p className="text-xs text-ink-3">{t('portal.orders.quantity', { quantity: o.quantity })}</p>}
      <p className="text-xs text-ink-3">{dateTime(o.created_at)}</p>
      {fetcher.data && !fetcher.data.ok && <Alert tone="error">{t('common.error.generic')}</Alert>}
      {steps.length > 0 && (
        <fetcher.Form method="post" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="order_id" value={o.id} />
          <Input name="note" maxLength={500} placeholder={t('portal.bookings.note')} aria-label={t('portal.bookings.note')} className="max-w-xs" />
          {steps.map((step, i) => (
            <Button key={step} type="submit" name="step" value={step} size="sm" variant={i === 0 ? 'primary' : 'ghost'} disabled={fetcher.state !== 'idle'}>
              {t(`portal.orders.${step}` as MessageKey)}
            </Button>
          ))}
        </fetcher.Form>
      )}
    </Card>
  )
}
