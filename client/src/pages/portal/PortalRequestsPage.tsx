import { data, useFetcher } from 'react-router'
import type { Route } from './+types/PortalRequestsPage'
import { listPortalRequests, requireMember, respondConfirmation, respondRenewal, type PortalRequest } from '@/features/portal/portal.server'
import { shortTime } from '@/features/prescriptions/prescriptions'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { zonedDateString } from '@/utils/time'
import { Button } from '@/components/ui/Button'
import { Alert, Badge, Card, EmptyState, SectionTitle } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'portal.requests.title')

export async function loader({ params, url, context }: Route.LoaderArgs) {
  const { supabase } = await requireMember({ url, context, providerId: params.providerId })
  return { requests: await listPortalRequests(supabase, params.providerId), today: zonedDateString(new Date()) }
}

export async function action({ request, params, url, context }: Route.ActionArgs) {
  const { supabase } = await requireMember({ url, context, providerId: params.providerId })
  const form = await request.formData()
  const text = (name: string, max = 500) => String(form.get(name) ?? '').trim().slice(0, max)
  const decision = text('decision', 40)
  try {
    if (form.get('kind') === 'confirmation') {
      await respondConfirmation(supabase, {
        id: text('id', 40),
        confirm: decision === 'confirm',
        note: text('note'),
        quantity: text('quantity', 100),
        supplyEndDate: text('supply_end_date', 10),
      })
    } else {
      await respondRenewal(supabase, { id: text('id', 40), action: decision, note: text('note'), newSupplyEndDate: text('new_supply_end_date', 10) })
    }
    return { ok: true }
  } catch {
    return data({ ok: false }, { status: 400 })
  }
}

export default function PortalRequestsPage({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  const { requests, today } = loaderData
  const pending = requests.filter((r) => r.status === 'pending')
  const done = requests.filter((r) => r.status !== 'pending')

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <SectionTitle>{t('portal.requests.pending')}</SectionTitle>
        {pending.length === 0 ? (
          <EmptyState title={t('portal.requests.none')} />
        ) : (
          <ul className="space-y-3">
            {pending.map((r) => (
              <RequestItem key={`${r.kind}-${r.id}`} request={r} today={today} />
            ))}
          </ul>
        )}
      </section>
      {done.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>{t('portal.requests.done')}</SectionTitle>
          <ul className="space-y-3">
            {done.map((r) => (
              <RequestItem key={`${r.kind}-${r.id}`} request={r} today={today} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function RequestItem({ request: r, today }: { request: PortalRequest; today: string }) {
  const { t, date, dateTime } = useI18n()
  const fetcher = useFetcher<typeof action>()
  const busy = fetcher.state !== 'idle'
  const isPending = r.status === 'pending'

  return (
    <Card as="li" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {t(`orders.kind.${r.kind}` as MessageKey)} · {dateTime(r.created_at)}
        </p>
        <div className="flex gap-1.5">
          {r.origin === 'automatic' && <Badge>{t('orders.automatic')}</Badge>}
          <Badge tone={isPending ? 'warning' : 'neutral'}>{t(`request.status.${r.status}` as MessageKey)}</Badge>
        </div>
      </div>
      <p className="text-sm">{t('portal.requests.patient', { name: r.patient_name || r.patient_email || '—' })}</p>
      <p className="text-sm text-ink-2">
        {t('portal.requests.medication', {
          medication: r.medication_name,
          dosage: r.dosage,
          unit: t(`me.unit.${r.unit}` as MessageKey),
          times: r.dose_times.map(shortTime).join(', '),
        })}
      </p>
      {r.supply_end_date && <p className="text-xs text-ink-3">{t('portal.requests.supply', { date: date(`${r.supply_end_date}T12:00:00`) })}</p>}
      {r.note && <p className="text-sm italic text-ink-2">« {r.note} »</p>}

      {fetcher.data && !fetcher.data.ok && <Alert tone="error">{t('common.error.invalid')}</Alert>}
      {isPending && (
        <fetcher.Form method="post" className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <input type="hidden" name="kind" value={r.kind} />
          <input type="hidden" name="id" value={r.id} />
          {r.kind === 'confirmation' ? (
            <>
              <Field label={t('portal.requests.quantity')} htmlFor={`quantity-${r.id}`} optional>
                <Input id={`quantity-${r.id}`} name="quantity" maxLength={100} />
              </Field>
              <Field label={t('portal.requests.supplyEnd')} htmlFor={`supply-${r.id}`} optional>
                <Input id={`supply-${r.id}`} name="supply_end_date" type="date" min={today} />
              </Field>
            </>
          ) : (
            <Field label={t('portal.requests.newSupplyEnd')} htmlFor={`newsupply-${r.id}`} className="sm:col-span-2">
              <Input id={`newsupply-${r.id}`} name="new_supply_end_date" type="date" min={today} />
            </Field>
          )}
          <Field label={t('portal.requests.note')} htmlFor={`note-${r.id}`} optional className="sm:col-span-3">
            <Input id={`note-${r.id}`} name="note" maxLength={500} />
          </Field>
          <div className="flex flex-wrap gap-2 sm:col-span-3">
            {(r.kind === 'confirmation'
              ? [
                  ['confirm', 'portal.requests.confirm'],
                  ['reject', 'portal.requests.reject'],
                ]
              : [
                  ['renew', 'portal.requests.renew'],
                  ['appointment_needed', 'portal.requests.appointment'],
                  ['decline', 'portal.requests.decline'],
                ]
            ).map(([value, label], i) => (
              <Button key={value} type="submit" name="decision" value={value} size="sm" variant={i === 0 ? 'primary' : 'ghost'} disabled={busy}>
                {t(label as MessageKey)}
              </Button>
            ))}
          </div>
        </fetcher.Form>
      )}
    </Card>
  )
}
