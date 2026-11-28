import { Form, Link, data, redirect, useNavigation } from 'react-router'
import type { Route } from './+types/BookPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import { bookSlot, getSlot } from '@/features/booking/booking.server'
import { getProviderDetail, listSpecialties } from '@/features/directory/directory.server'
import { specialtyName } from '@/features/directory/directory'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { Button } from '@/components/ui/Button'
import { Alert, Card } from '@/components/ui/Card'
import { Field, Textarea } from '@/components/ui/Field'
import { linkClasses } from '@/components/ui/styles'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'booking.confirm.title')

export async function loader({ params, url, context }: Route.LoaderArgs) {
  requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const [slot, detail, specialties] = await Promise.all([
    getSlot(supabase, params.slotId),
    getProviderDetail(supabase, params.id),
    listSpecialties(supabase),
  ])
  if (!detail || (slot && slot.provider_id !== detail.provider.id)) throw data(null, { status: 404 })
  // Booked slots aren't visible to patients (only open ones are public): someone just took it.
  if (!slot) return { slot: null, provider: detail.provider, specialty: null }
  return { slot, provider: detail.provider, specialty: specialties.find((s) => s.code === slot.specialty_code) ?? null }
}

export async function action({ request, params, url, context }: Route.ActionArgs) {
  requireUser({ url, context })
  const form = await request.formData()
  const result = await bookSlot(context.get(supabaseContext), params.slotId, String(form.get('reason') ?? '').trim())
  if (!result.ok) return data({ error: result.error }, { status: 409 })
  throw redirect('/me/appointments?booked=1')
}

export default function BookPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t, dateTime, locale } = useI18n()
  const navigation = useNavigation()
  const { slot, provider, specialty } = loaderData

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <Link to={`/providers/${provider.id}`} className={`${linkClasses} text-sm`}>
        ← {provider.name}
      </Link>
      <Card className="space-y-4 p-6">
        <h1 className="font-display text-2xl">{t('booking.confirm.title')}</h1>
        <div className="space-y-1">
          <p className="font-semibold">{provider.name}</p>
          {slot && <p>{t('booking.confirm.when', { date: dateTime(slot.starts_at) })}</p>}
          {specialty && <p className="text-ink-2">{t('booking.confirm.service', { service: specialtyName(specialty, locale) })}</p>}
          <p className="text-sm text-ink-2">{provider.address}</p>
        </div>

        {actionData?.error && <Alert tone="error">{t(`booking.error.${actionData.error}` as MessageKey)}</Alert>}

        {slot?.status === 'open' && !actionData?.error ? (
          <Form method="post" className="space-y-4">
            <Field label={t('booking.confirm.reason')} htmlFor="reason" hint={t('booking.confirm.reasonHint')}>
              <Textarea id="reason" name="reason" rows={3} maxLength={500} aria-describedby="reason-hint" />
            </Field>
            <p className="text-xs text-ink-3">{t('booking.confirm.shared')}</p>
            <Button type="submit" block size="lg" disabled={navigation.state === 'submitting'}>
              {t('booking.confirm.submit')}
            </Button>
          </Form>
        ) : (
          <>
            {!actionData?.error && <Alert tone="warning">{t('booking.error.taken')}</Alert>}
            <Link to={`/providers/${provider.id}`} className={linkClasses}>
              {t('booking.next')} →
            </Link>
          </>
        )}
      </Card>
    </div>
  )
}
