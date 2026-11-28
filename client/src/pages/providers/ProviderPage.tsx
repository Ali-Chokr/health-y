import { data, Form, Link, useFetcher, useSearchParams } from 'react-router'
import type { Route } from './+types/ProviderPage'
import { requireUser, supabaseContext, userContext } from '@/features/auth/auth.server'
import { getProviderDetail, submitListingReport } from '@/features/directory/directory.server'
import { isSaved, setSaved } from '@/features/me/me.server'
import { listOpenSlots, type Slot } from '@/features/booking/booking.server'
import {
  REPORT_KINDS,
  languageNames,
  specialtyDescription,
  specialtyName,
  type OpeningHours,
  type ProviderService,
  type ReportKind,
} from '@/features/directory/directory'
import { CLIC_SANTE_SERVICES, OFFICIAL_LINKS, RVSQ_SERVICES } from '@/features/directory/official'
import { CoverageBadge } from '@/features/directory/components/CoverageBadge'
import { useI18n } from '@/i18n/context'
import { localeFromMatches } from '@/i18n/meta'
import { createTranslator, plainSpaces } from '@/i18n/translator'
import type { MessageKey } from '@/i18n/messages'
import { clientKey, rateLimit } from '@/utils/rateLimit.server'
import { formResult } from '@/utils/formResult'
import { zonedDateString, zonedParts } from '@/utils/time'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Alert, Badge, Card, SectionTitle } from '@/components/ui/Card'
import { Field, Select, Textarea } from '@/components/ui/Field'
import { buttonClasses, linkClasses } from '@/components/ui/styles'

export async function loader({ params, context }: Route.LoaderArgs) {
  const supabase = context.get(supabaseContext)
  const user = context.get(userContext)
  const detail = await getProviderDetail(supabase, params.id)
  if (!detail) throw data(null, { status: 404 })
  const [saved, slots] = await Promise.all([
    user ? isSaved(supabase, user.id, params.id) : false,
    detail.provider.is_partner && detail.provider.booking_enabled ? listOpenSlots(supabase, params.id) : [],
  ])
  // Decided on the server so the highlighted day matches between server and browser.
  return { ...detail, saved, slots, todayWeekday: zonedParts(new Date()).weekday }
}

export const meta: Route.MetaFunction = ({ data: page, matches }) => {
  const { t } = createTranslator(localeFromMatches(matches))
  if (!page) return [{ title: t('error.notFound.title') }]
  const { provider } = page
  return [
    { title: `${provider.name} · ${t('app.name')}` },
    { name: 'description', content: `${t(`directory.type.${provider.type}` as MessageKey)} · ${provider.address}, ${provider.city}` },
  ]
}

type ReportResult = { intent: 'report'; ok: boolean; error?: 'invalid' | 'rate_limited' }

export async function action({ request, params, url, context }: Route.ActionArgs) {
  const form = await request.formData()
  const intent = form.get('intent')

  if (intent === 'save' || intent === 'unsave') {
    // Visitors are sent to sign in, then back here.
    const user = requireUser({ url, context })
    await setSaved(context.get(supabaseContext), user.id, params.id, intent === 'save')
    return { intent, ok: true }
  }

  const fail = (error: 'invalid' | 'rate_limited', status: number) => data<ReportResult>({ intent: 'report', ok: false, error }, { status })
  if (intent !== 'report') return fail('invalid', 400)

  // Bots fill every field; people never see this one.
  if (String(form.get('website') ?? '') !== '') return { intent: 'report', ok: true } satisfies ReportResult

  if (!rateLimit(`report:${clientKey(request)}`, 5, 10 * 60_000).ok) return fail('rate_limited', 429)

  const kind = form.get('kind')
  if (typeof kind !== 'string' || !(REPORT_KINDS as readonly string[]).includes(kind)) return fail('invalid', 400)

  await submitListingReport(context.get(supabaseContext), params.id, kind as ReportKind, String(form.get('message') ?? '').trim())
  return { intent: 'report', ok: true } satisfies ReportResult
}

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0]

export default function ProviderPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t, date, locale, intlLocale } = useI18n()
  const [searchParams] = useSearchParams()
  const { provider, services, hours, open_now: openNow, todayWeekday, saved, slots } = loaderData
  // Coming from a search for one kind of care: open that service.
  const openService = searchParams.get('service')
  const serviceCodes = new Set(services.map((s) => s.code))
  const todayHours = hours.filter((h) => h.weekday === todayWeekday)
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${provider.latitude},${provider.longitude}`
  const description = locale === 'fr' ? provider.description_fr : provider.description_en

  return (
    <article className="space-y-6">
      <Link to="/find" className={`${linkClasses} text-sm`}>
        ← {t('provider.back')}
      </Link>

      <header className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <Badge>{t(`directory.type.${provider.type}` as MessageKey)}</Badge>
          <Badge>{t(`directory.network.${provider.network}` as MessageKey)}</Badge>
          {provider.is_partner && <Badge tone="accent">{t('provider.trust.partner')}</Badge>}
          {provider.registry_verified && <Badge>✓ {t('card.verified')}</Badge>}
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="font-display text-3xl tracking-tight sm:text-4xl">{provider.name}</h1>
          <Form method="post">
            <input type="hidden" name="intent" value={saved ? 'unsave' : 'save'} />
            <Button type="submit" variant="outline" size="sm" aria-pressed={saved}>
              {saved ? `★ ${t('me.saved.remove')}` : `☆ ${t('me.saved.add')}`}
            </Button>
          </Form>
        </div>
        <p className="flex flex-wrap items-center gap-2 text-ink-2">
          <Badge tone={openNow ? 'success' : 'neutral'}>{t(openNow ? 'provider.openNow' : 'provider.closedNow')}</Badge>
          <span>
            {todayHours.length
              ? t('provider.todayHours', { hours: todayHours.map((h) => formatRange(h, intlLocale, t)).join(', ') })
              : t('provider.closedToday')}
          </span>
        </p>
        {description && <p className="max-w-2xl text-ink-2">{description}</p>}
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Card className="space-y-4">
            <div className="space-y-1">
              <SectionTitle>{t('provider.services')}</SectionTitle>
              <p className="text-sm text-ink-3">{t('provider.services.hint')}</p>
            </div>
            <ul className="divide-y divide-line">
              {services.map((service) => (
                <ServiceItem
                  key={service.code}
                  service={service}
                  providerName={provider.name}
                  open={openService === service.code}
                  bookable={slots.some((slot) => slot.specialty_code === service.code)}
                />
              ))}
            </ul>
          </Card>

          <Card className="space-y-3">
            <SectionTitle>{t('provider.hours')}</SectionTitle>
            <WeekHours hours={hours} todayWeekday={todayWeekday} />
          </Card>

          <ReportMistake actionData={actionData} />
        </div>

        <aside className="space-y-4">
          <Card className="space-y-3 text-sm">
            <h2 className="font-semibold">{t('provider.contact')}</h2>
            <p>
              {provider.address}
              <br />
              {provider.city} {provider.postal_code}
            </p>
            <a href={directions} target="_blank" rel="noreferrer" className={linkClasses}>
              {t('provider.directions')} ↗
            </a>
            {provider.phone && (
              <p>
                {t('provider.phone')} :{' '}
                <a href={`tel:${provider.phone}`} className={linkClasses}>
                  {provider.phone}
                </a>
              </p>
            )}
            {provider.website && (
              <p>
                <a href={provider.website} target="_blank" rel="noreferrer" className={linkClasses}>
                  {t('provider.website')} ↗
                </a>
              </p>
            )}
            {provider.email && <p className="break-all text-ink-2">{provider.email}</p>}
          </Card>

          {provider.is_partner && provider.booking_enabled && <OnlineBooking providerId={provider.id} slots={slots} />}

          <Card className="space-y-3 text-sm">
            <h2 className="font-semibold">{t('provider.booking.title')}</h2>
            {provider.booking_url ? (
              <ButtonLink to={provider.booking_url} target="_blank" rel="noreferrer" variant="outline" size="sm">
                {t('provider.booking.external')} ↗
              </ButtonLink>
            ) : (
              <p className="text-ink-2">{t('provider.booking.call')}</p>
            )}
            {[...serviceCodes].some((c) => RVSQ_SERVICES.has(c)) && (
              <p className="text-ink-2">
                <a href={OFFICIAL_LINKS.rvsq} target="_blank" rel="noreferrer" className={linkClasses}>
                  {t('provider.booking.rvsq')}
                </a>
              </p>
            )}
            {[...serviceCodes].some((c) => CLIC_SANTE_SERVICES.has(c)) && (
              <p className="text-ink-2">
                <a href={OFFICIAL_LINKS.clicSante} target="_blank" rel="noreferrer" className={linkClasses}>
                  {t('provider.booking.clicsante')}
                </a>
              </p>
            )}
          </Card>

          <Card className="space-y-2 text-sm">
            <h2 className="font-semibold">{t('provider.onSite')}</h2>
            <p>
              <span className="text-ink-2">{t('provider.languages')} :</span> {languageNames(provider.languages, intlLocale)}
            </p>
            <p>
              {t(
                provider.wheelchair_accessible === true
                  ? 'provider.wheelchair.yes'
                  : provider.wheelchair_accessible === false
                    ? 'provider.wheelchair.no'
                    : 'provider.wheelchair.unknown',
              )}
            </p>
          </Card>

          <Card className="space-y-2 text-sm">
            <h2 className="font-semibold">{t('provider.trust.title')}</h2>
            {provider.source === 'synthetic' && <Alert tone="warning">{t('provider.trust.synthetic')}</Alert>}
            <p>{t(provider.registry_verified ? 'provider.trust.verified' : 'provider.trust.notVerified')}</p>
            {provider.is_partner && <p>{t('provider.trust.partner')}</p>}
            {provider.last_verified_at && <p className="text-ink-3">{t('provider.trust.updated', { date: date(provider.last_verified_at) })}</p>}
            <Link to={`/providers/${provider.id}/claim`} className={`${linkClasses} block pt-1`}>
              {t('claim.cta')}
            </Link>
          </Card>
        </aside>
      </div>
    </article>
  )
}

/**
 * One service: the facts at a glance, and once opened, what this place says about it, what this
 * kind of care is, and where to go next. A <details> element, so it also works without JavaScript.
 */
function ServiceItem({ service, providerName, open, bookable }: { service: ProviderService; providerName: string; open: boolean; bookable: boolean }) {
  const { t, tp, number, locale } = useI18n()
  const name = specialtyName(service, locale)
  const own = locale === 'fr' ? service.description_fr : service.description_en
  const general = specialtyDescription({ description_fr: service.specialty_description_fr ?? '', description_en: service.specialty_description_en ?? '' }, locale)
  const official = RVSQ_SERVICES.has(service.code) ? 'rvsq' : CLIC_SANTE_SERVICES.has(service.code) ? 'clicSante' : null

  return (
    <li id={`service-${service.code}`} className="py-3 first:pt-0 last:pb-0">
      <details open={open} className="group">
        <summary className="cursor-pointer list-none space-y-1.5 rounded-md [&::-webkit-details-marker]:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium group-hover:underline">
              <span aria-hidden="true" className="inline-block text-ink-3 transition-transform group-open:rotate-90">
                ›
              </span>
              {name}
            </span>
            <CoverageBadge coverage={service.coverage} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 pl-5 text-sm text-ink-2">
            {service.accepting_new_patients !== null && (
              <span className={service.accepting_new_patients ? 'text-green-800' : ''}>
                {t(service.accepting_new_patients ? 'provider.services.accepting' : 'provider.services.notAccepting')}
              </span>
            )}
            {service.price_from_cents !== null && (
              <span>
                {t('provider.services.priceFrom', {
                  price: number(service.price_from_cents / 100, { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }),
                })}
              </span>
            )}
            {service.wait_days !== null && <span>{tp('provider.services.wait', service.wait_days)}</span>}
            {service.requires_referral && <span className="text-ink-3">{t('provider.services.referral')}</span>}
          </div>
        </summary>

        <div className="mt-3 ml-5 space-y-3 rounded-lg bg-surface-2 p-4 text-sm">
          <div className="space-y-1">
            <h3 className="font-semibold">{t('provider.service.here', { provider: providerName })}</h3>
            <p className={own ? 'text-ink-1' : 'text-ink-3'}>{own ?? t('provider.service.noDescription')}</p>
          </div>
          {general && (
            <div className="space-y-1">
              <h3 className="font-semibold">{t('provider.service.whatIsIt', { service: name })}</h3>
              <p className="text-ink-2">{general}</p>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
            {bookable && (
              // A plain anchor: it only scrolls to the times further down the page.
              <a href="#online-booking" className={buttonClasses({ size: 'sm' })}>
                {t('provider.service.book')}
              </a>
            )}
            {official && (
              <a href={OFFICIAL_LINKS[official]} target="_blank" rel="noreferrer" className={linkClasses}>
                {t(official === 'rvsq' ? 'provider.booking.rvsq' : 'provider.booking.clicsante')} ↗
              </a>
            )}
            <Link to={`/find?${new URLSearchParams({ service: service.code })}`} className={linkClasses}>
              {t('provider.service.elsewhere')} →
            </Link>
          </div>
        </div>
      </details>
    </li>
  )
}

/** Next open times, grouped by day; each opens the booking confirmation page. */
function OnlineBooking({ providerId, slots }: { providerId: string; slots: Slot[] }) {
  const { t, date, time } = useI18n()
  const days = new Map<string, Slot[]>()
  for (const slot of slots) {
    const day = zonedDateString(new Date(slot.starts_at))
    if (days.size >= 5 && !days.has(day)) break
    days.set(day, [...(days.get(day) ?? []), slot])
  }

  return (
    <Card id="online-booking" className="scroll-mt-24 space-y-3 border-accent/40 text-sm">
      <h2 className="font-semibold">{t('booking.title')}</h2>
      {days.size === 0 ? (
        <p className="text-ink-2">{t('booking.none')}</p>
      ) : (
        <>
          <p className="text-ink-2">{t('booking.choose')}</p>
          {[...days].map(([day, daySlots]) => (
            <div key={day} className="space-y-1.5">
              <p className="font-medium capitalize">{date(daySlots[0]!.starts_at, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
              <div className="flex flex-wrap gap-1.5">
                {daySlots.map((slot) => (
                  <Link
                    key={slot.id}
                    to={`/providers/${providerId}/book/${slot.id}`}
                    className="rounded-md border border-accent/40 bg-accent-soft/40 px-2 py-1 font-medium text-accent-strong hover:bg-accent-soft"
                  >
                    {time(slot.starts_at)}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </>
      )}
    </Card>
  )
}

function formatTime(hhmm: string, intlLocale: string): string {
  const [h, m] = hhmm.split(':').map(Number) as [number, number]
  return plainSpaces(
    new Intl.DateTimeFormat(intlLocale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 1, h % 24, m)),
  )
}

function formatRange(h: OpeningHours, intlLocale: string, t: (key: MessageKey) => string): string {
  if (h.opens === '00:00' && h.closes === '24:00') return t('provider.open24h')
  return `${formatTime(h.opens, intlLocale)} – ${formatTime(h.closes, intlLocale)}`
}

function WeekHours({ hours, todayWeekday }: { hours: OpeningHours[]; todayWeekday: number }) {
  const { t, intlLocale } = useI18n()
  // 2026-11-01 is a Sunday: weekday n is that date + n days.
  const dayName = (weekday: number) =>
    new Intl.DateTimeFormat(intlLocale, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 10, 1 + weekday))

  return (
    <table className="w-full text-sm">
      <tbody>
        {MONDAY_FIRST.map((weekday) => {
          const ranges = hours.filter((h) => h.weekday === weekday)
          const isToday = weekday === todayWeekday
          return (
            <tr key={weekday} className={isToday ? 'font-semibold text-ink-1' : 'text-ink-2'}>
              <th scope="row" className="py-1 pr-4 text-left font-normal capitalize">
                {dayName(weekday)}
                {isToday && <span className="ml-1 text-xs text-accent-strong">({t('provider.hours.today')})</span>}
              </th>
              <td className="py-1 text-right">{ranges.length ? ranges.map((h) => formatRange(h, intlLocale, t)).join(', ') : t('provider.hours.closed')}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function ReportMistake({ actionData }: { actionData?: { intent: string; ok: boolean; error?: ReportResult['error'] } }) {
  const { t } = useI18n()
  const fetcher = useFetcher<ReportResult>()
  const result = formResult(fetcher.data, actionData, 'report')
  const busy = fetcher.state !== 'idle'

  return (
    <details className="rounded-xl border border-line bg-surface-1 p-5" open={result !== undefined}>
      <summary className="cursor-pointer text-sm font-semibold">{t('provider.report.title')}</summary>
      {result?.ok ? (
        <Alert tone="success" className="mt-4">
          {t('provider.report.thanks')}
        </Alert>
      ) : (
        <fetcher.Form method="post" className="mt-4 space-y-3">
          <input type="hidden" name="intent" value="report" />
          <div aria-hidden="true" className="hidden">
            <label>
              Website <input name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          {result && !result.ok && (
            <Alert tone="error">{t(result.error === 'rate_limited' ? 'provider.report.rateLimited' : 'common.error.generic')}</Alert>
          )}
          <Field label={t('provider.report.kind')} htmlFor="kind">
            <Select id="kind" name="kind" defaultValue="wrong_hours">
              {REPORT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`provider.report.kind.${kind}` as MessageKey)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('provider.report.message')} htmlFor="message" optional>
            <Textarea id="message" name="message" rows={3} maxLength={1000} />
          </Field>
          <Button type="submit" variant="outline" disabled={busy}>
            {busy ? t('common.sending') : t('provider.report.submit')}
          </Button>
        </fetcher.Form>
      )}
    </details>
  )
}
