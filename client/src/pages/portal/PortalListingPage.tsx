import { Form, data, useNavigation } from 'react-router'
import type { Route } from './+types/PortalListingPage'
import { requireMember, setHours, updateListing, updateService } from '@/features/portal/portal.server'
import { getProviderDetail } from '@/features/directory/directory.server'
import { LANGUAGES, specialtyName, type OpeningHours } from '@/features/directory/directory'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import { Button } from '@/components/ui/Button'
import { Alert, Card, SectionTitle } from '@/components/ui/Card'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/Field'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'portal.tabs.listing')

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0]
const TIME = /^\d\d:\d\d$/

export async function loader({ params, url, context }: Route.LoaderArgs) {
  const { supabase } = await requireMember({ url, context, providerId: params.providerId })
  const detail = await getProviderDetail(supabase, params.providerId)
  if (!detail) throw data(null, { status: 404 })
  return detail
}

export async function action({ request, params, url, context }: Route.ActionArgs) {
  const { supabase } = await requireMember({ url, context, providerId: params.providerId })
  const form = await request.formData()
  const text = (name: string, max = 300) => String(form.get(name) ?? '').trim().slice(0, max)
  const intent = form.get('intent')

  if (intent === 'listing') {
    const languages = text('languages', 100)
      .split(',')
      .map((code) => code.trim().toLowerCase())
      .filter((code) => (LANGUAGES as readonly string[]).includes(code))
    if (languages.length === 0) return data({ intent: 'listing', ok: false }, { status: 400 })
    const wheelchair = form.get('wheelchair')
    await updateListing(supabase, params.providerId, {
      phone: text('phone', 30),
      email: text('email', 120),
      website: text('website', 300),
      bookingUrl: text('booking_url', 300),
      languages: [...new Set(languages)],
      wheelchair: wheelchair === 'yes' ? true : wheelchair === 'no' ? false : null,
      descriptionFr: text('description_fr', 1000),
      descriptionEn: text('description_en', 1000),
      bookingEnabled: form.get('booking_enabled') === 'on',
      offersDelivery: form.get('offers_delivery') === 'on',
    })
    return { intent: 'listing', ok: true }
  }

  if (intent === 'service') {
    const number = (name: string) => {
      const value = text(name, 10)
      return value === '' ? null : Math.max(0, Math.round(Number(value)))
    }
    const price = number('price_from')
    await updateService(supabase, params.providerId, {
      specialtyCode: text('specialty_code', 40),
      accepting: form.get('accepting') === 'yes' ? true : form.get('accepting') === 'no' ? false : null,
      priceFromCents: price === null ? null : price * 100,
      waitDays: number('wait_days'),
      descriptionFr: text('description_fr', 1000),
      descriptionEn: text('description_en', 1000),
    })
    return { intent: 'service', ok: true }
  }

  if (intent === 'hours') {
    const hours: OpeningHours[] = []
    for (const weekday of MONDAY_FIRST) {
      if (form.get(`closed_${weekday}`) === 'on') continue
      const opens = text(`opens_${weekday}`, 5)
      const closes = text(`closes_${weekday}`, 5)
      if (TIME.test(opens) && TIME.test(closes) && closes > opens) hours.push({ weekday, opens, closes })
    }
    await setHours(supabase, params.providerId, hours)
    return { intent: 'hours', ok: true }
  }

  return data({ intent: 'unknown', ok: false }, { status: 400 })
}

export default function PortalListingPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t, locale, intlLocale } = useI18n()
  const navigation = useNavigation()
  const { provider, services, hours } = loaderData
  const busy = navigation.state === 'submitting'
  const dayName = (weekday: number) =>
    new Intl.DateTimeFormat(intlLocale, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 10, 1 + weekday))
  const feedback = (intent: string) =>
    actionData?.intent === intent ? (
      <Alert tone={actionData.ok ? 'success' : 'error'}>{t(actionData.ok ? 'portal.listing.saved' : 'common.error.invalid')}</Alert>
    ) : null

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <SectionTitle>{t('portal.listing.contact')}</SectionTitle>
        {feedback('listing')}
        <Form method="post" className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="intent" value="listing" />
          <Field label={t('portal.listing.phone')} htmlFor="phone">
            <Input id="phone" name="phone" type="tel" defaultValue={provider.phone ?? ''} maxLength={30} />
          </Field>
          <Field label={t('portal.listing.email')} htmlFor="email">
            <Input id="email" name="email" type="email" defaultValue={provider.email ?? ''} maxLength={120} />
          </Field>
          <Field label={t('portal.listing.website')} htmlFor="website">
            <Input id="website" name="website" type="url" defaultValue={provider.website ?? ''} maxLength={300} />
          </Field>
          <Field label={t('portal.listing.bookingUrl')} htmlFor="booking_url">
            <Input id="booking_url" name="booking_url" type="url" defaultValue={provider.booking_url ?? ''} maxLength={300} />
          </Field>
          <Field label={t('portal.listing.languages')} htmlFor="languages">
            <Input id="languages" name="languages" defaultValue={provider.languages.join(', ')} maxLength={100} />
          </Field>
          <Field label={t('portal.listing.wheelchair')} htmlFor="wheelchair">
            <Select
              id="wheelchair"
              name="wheelchair"
              defaultValue={provider.wheelchair_accessible === true ? 'yes' : provider.wheelchair_accessible === false ? 'no' : ''}
            >
              <option value="">—</option>
              <option value="yes">{t('common.yes')}</option>
              <option value="no">{t('common.no')}</option>
            </Select>
          </Field>
          <Field label={t('portal.listing.descriptionFr')} htmlFor="description_fr">
            <Textarea id="description_fr" name="description_fr" rows={3} maxLength={1000} defaultValue={provider.description_fr ?? ''} />
          </Field>
          <Field label={t('portal.listing.descriptionEn')} htmlFor="description_en">
            <Textarea id="description_en" name="description_en" rows={3} maxLength={1000} defaultValue={provider.description_en ?? ''} />
          </Field>
          <div className="space-y-2 sm:col-span-2">
            <Checkbox name="booking_enabled" defaultChecked={provider.booking_enabled} label={t('portal.listing.bookingEnabled')} className="flex" />
            {provider.type === 'pharmacy' && (
              <Checkbox name="offers_delivery" defaultChecked={provider.offers_delivery} label={t('portal.listing.delivery')} className="flex" />
            )}
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={busy}>
              {t('common.save')}
            </Button>
          </div>
        </Form>
      </Card>

      <Card className="space-y-4">
        <SectionTitle>{t('portal.listing.services')}</SectionTitle>
        {feedback('service')}
        <ul className="space-y-3">
          {services.map((service) => (
            <li key={service.code}>
              <Form method="post" className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-[1.4fr_1fr_1fr_1fr] sm:items-end">
                <input type="hidden" name="intent" value="service" />
                <input type="hidden" name="specialty_code" value={service.code} />
                <p className="font-medium sm:self-center">{specialtyName(service, locale)}</p>
                <Field label={t('portal.listing.accepting')} htmlFor={`accepting-${service.code}`}>
                  <Select
                    id={`accepting-${service.code}`}
                    name="accepting"
                    defaultValue={service.accepting_new_patients === true ? 'yes' : service.accepting_new_patients === false ? 'no' : ''}
                  >
                    <option value="">—</option>
                    <option value="yes">{t('common.yes')}</option>
                    <option value="no">{t('common.no')}</option>
                  </Select>
                </Field>
                <Field label={t('portal.listing.priceFrom')} htmlFor={`price-${service.code}`}>
                  <Input
                    id={`price-${service.code}`}
                    name="price_from"
                    type="number"
                    min={0}
                    defaultValue={service.price_from_cents === null ? '' : service.price_from_cents / 100}
                  />
                </Field>
                <Field label={t('portal.listing.waitDays')} htmlFor={`wait-${service.code}`}>
                  <Input id={`wait-${service.code}`} name="wait_days" type="number" min={0} max={365} defaultValue={service.wait_days ?? ''} />
                </Field>
                <Field
                  label={t('portal.listing.serviceDescriptionFr')}
                  htmlFor={`service-fr-${service.code}`}
                  hint={t('portal.listing.serviceDescriptionHint')}
                  optional
                  className="sm:col-span-2"
                >
                  <Textarea
                    id={`service-fr-${service.code}`}
                    name="description_fr"
                    rows={3}
                    maxLength={1000}
                    defaultValue={service.description_fr ?? ''}
                    aria-describedby={`service-fr-${service.code}-hint`}
                  />
                </Field>
                <Field label={t('portal.listing.serviceDescriptionEn')} htmlFor={`service-en-${service.code}`} optional className="sm:col-span-2">
                  <Textarea id={`service-en-${service.code}`} name="description_en" rows={3} maxLength={1000} defaultValue={service.description_en ?? ''} />
                </Field>
                <div className="sm:col-span-4">
                  <Button type="submit" variant="outline" size="sm" disabled={busy}>
                    {t('common.save')}
                  </Button>
                </div>
              </Form>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-4">
        <SectionTitle>{t('portal.listing.hours')}</SectionTitle>
        {feedback('hours')}
        <Form method="post" className="space-y-2">
          <input type="hidden" name="intent" value="hours" />
          {MONDAY_FIRST.map((weekday) => {
            const range = hours.find((h) => h.weekday === weekday)
            return (
              <div key={weekday} className="flex flex-wrap items-center gap-3">
                <span className="w-28 text-sm capitalize">{dayName(weekday)}</span>
                <Input type="time" name={`opens_${weekday}`} defaultValue={range?.opens === '24:00' ? '' : (range?.opens ?? '09:00')} className="w-32" aria-label={`${dayName(weekday)} – ${t('portal.slots.start')}`} />
                <Input type="time" name={`closes_${weekday}`} defaultValue={range ? (range.closes === '24:00' ? '23:59' : range.closes) : '17:00'} className="w-32" aria-label={`${dayName(weekday)} – ${t('portal.slots.end')}`} />
                <Checkbox name={`closed_${weekday}`} defaultChecked={!range} label={t('portal.listing.closed')} />
              </div>
            )
          })}
          <Button type="submit" disabled={busy}>
            {t('common.save')}
          </Button>
        </Form>
      </Card>
    </div>
  )
}
