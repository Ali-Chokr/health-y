import { Form, data, useNavigation } from 'react-router'
import { z } from 'zod'
import type { Route } from './+types/PortalSlotsPage'
import { cancelSlot, createSlots, listProviderSlots, requireMember } from '@/features/portal/portal.server'
import { getProviderDetail } from '@/features/directory/directory.server'
import { specialtyName } from '@/features/directory/directory'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { zonedDateString } from '@/utils/time'
import { Button } from '@/components/ui/Button'
import { Alert, Badge, Card, EmptyState, SectionTitle } from '@/components/ui/Card'
import { Field, Input, Select } from '@/components/ui/Field'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'portal.tabs.slots')

const slotInput = z.object({
  specialty_code: z.string().min(1).max(40),
  date: z.iso.date(),
  start: z.string().regex(/^\d\d:\d\d$/),
  end: z.string().regex(/^\d\d:\d\d$/),
  duration: z.coerce.number().int().min(10).max(240),
})

export async function loader({ params, url, context }: Route.LoaderArgs) {
  const { supabase } = await requireMember({ url, context, providerId: params.providerId })
  const [detail, slots] = await Promise.all([getProviderDetail(supabase, params.providerId), listProviderSlots(supabase, params.providerId)])
  return { services: detail?.services ?? [], bookingEnabled: detail?.provider.booking_enabled ?? false, slots, today: zonedDateString(new Date()) }
}

export async function action({ request, params, url, context }: Route.ActionArgs) {
  const { supabase } = await requireMember({ url, context, providerId: params.providerId })
  const form = await request.formData()

  if (form.get('intent') === 'remove') {
    await cancelSlot(supabase, String(form.get('slot_id') ?? ''))
    return { created: null, error: null }
  }
  const parsed = slotInput.safeParse(Object.fromEntries(form))
  if (!parsed.success) return data({ created: null, error: 'invalid' as const }, { status: 400 })
  try {
    const created = await createSlots(supabase, {
      providerId: params.providerId,
      specialtyCode: parsed.data.specialty_code,
      date: parsed.data.date,
      start: parsed.data.start,
      end: parsed.data.end,
      duration: parsed.data.duration,
    })
    return { created, error: null }
  } catch {
    return data({ created: null, error: 'invalid' as const }, { status: 400 })
  }
}

export default function PortalSlotsPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t, tp, dateTime, locale } = useI18n()
  const navigation = useNavigation()
  const { services, bookingEnabled, slots, today } = loaderData

  return (
    <div className="space-y-6">
      {!bookingEnabled && <Alert tone="warning">{t('portal.slots.bookingOff')}</Alert>}

      <Card className="space-y-4">
        <SectionTitle>{t('portal.slots.create')}</SectionTitle>
        {actionData?.created !== null && actionData?.created !== undefined && (
          <Alert tone="success">{tp('portal.slots.created', actionData.created)}</Alert>
        )}
        {actionData?.error && <Alert tone="error">{t('common.error.invalid')}</Alert>}
        <Form method="post" className="grid gap-3 sm:grid-cols-5 sm:items-end">
          <input type="hidden" name="intent" value="create" />
          <Field label={t('portal.slots.service')} htmlFor="specialty_code" className="sm:col-span-5 lg:col-span-1">
            <Select id="specialty_code" name="specialty_code">
              {services.map((s) => (
                <option key={s.code} value={s.code}>
                  {specialtyName(s, locale)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('portal.slots.date')} htmlFor="date">
            <Input id="date" name="date" type="date" min={today} defaultValue={today} required />
          </Field>
          <Field label={t('portal.slots.start')} htmlFor="start">
            <Input id="start" name="start" type="time" defaultValue="09:00" required />
          </Field>
          <Field label={t('portal.slots.end')} htmlFor="end">
            <Input id="end" name="end" type="time" defaultValue="12:00" required />
          </Field>
          <Field label={t('portal.slots.duration')} htmlFor="duration">
            <Input id="duration" name="duration" type="number" min={10} max={240} step={5} defaultValue={30} required />
          </Field>
          <div className="sm:col-span-5">
            <Button type="submit" disabled={navigation.state === 'submitting'}>
              {t('portal.slots.submit')}
            </Button>
          </div>
        </Form>
      </Card>

      <section className="space-y-3">
        <SectionTitle>{t('portal.slots.upcoming')}</SectionTitle>
        {slots.length === 0 ? (
          <EmptyState title={t('portal.slots.none')} />
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface-1">
            {slots.map((slot) => (
              <li key={slot.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                <span>{dateTime(slot.starts_at)}</span>
                <span className="flex items-center gap-2">
                  <Badge tone={slot.status === 'open' ? 'success' : 'accent'}>{t(`portal.slots.status.${slot.status}` as MessageKey)}</Badge>
                  {slot.status === 'open' && (
                    <Form method="post">
                      <input type="hidden" name="intent" value="remove" />
                      <input type="hidden" name="slot_id" value={slot.id} />
                      <Button type="submit" variant="ghost" size="sm">
                        {t('portal.slots.remove')}
                      </Button>
                    </Form>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
