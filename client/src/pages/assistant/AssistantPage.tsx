import { Form, Link, data, useNavigation } from 'react-router'
import type { Route } from './+types/AssistantPage'
import { supabaseContext, userContext } from '@/features/auth/auth.server'
import { listSpecialties } from '@/features/directory/directory.server'
import { specialtyDescription, specialtyName, type Specialty } from '@/features/directory/directory'
import { suggestCare, type AssistantResult } from '@/features/assistant/assistant.server'
import { MAX_REQUEST_LENGTH } from '@/features/assistant/sanitize'
import type { EmergencyKind } from '@/features/assistant/emergency'
import { localeContext } from '@/i18n/locale.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { clientKey, rateLimit } from '@/utils/rateLimit.server'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Alert, Badge, Card, PageHeader, SectionTitle } from '@/components/ui/Card'
import { Field, Input, Textarea } from '@/components/ui/Field'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'assistant.title', { descriptionKey: 'assistant.lead' })

export async function loader({ context }: Route.LoaderArgs) {
  return { specialties: await listSpecialties(context.get(supabaseContext)) }
}

type ActionResult = { text: string; near: string; result?: AssistantResult; error?: 'short' | 'rateLimited' }

export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData()
  const text = String(form.get('text') ?? '').trim().slice(0, MAX_REQUEST_LENGTH)
  const near = String(form.get('near') ?? '').trim().slice(0, 60)
  if (text.length < 3) return data<ActionResult>({ text, near, error: 'short' }, { status: 400 })

  // Each request may call a paid API: limit per visitor (more for signed-in users).
  const user = context.get(userContext)
  const limit = user ? rateLimit(`assistant:user:${user.id}`, 30, 3_600_000) : rateLimit(`assistant:${clientKey(request)}`, 10, 3_600_000)
  if (!limit.ok) return data<ActionResult>({ text, near, error: 'rateLimited' }, { status: 429 })

  const specialties = await listSpecialties(context.get(supabaseContext))
  const result = await suggestCare({ text, locale: context.get(localeContext), specialties })
  return { text, near, result } as ActionResult
}

export default function AssistantPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useI18n()
  const navigation = useNavigation()
  const busy = navigation.state === 'submitting'
  const result = actionData?.result

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t('assistant.title')} description={t('assistant.lead')} />

      {result?.kind === 'emergency' && <EmergencyBox signs={result.signs} />}

      <Card>
        <Form method="post" className="space-y-4">
          {actionData?.error && <Alert tone="error">{t(actionData.error === 'short' ? 'assistant.error.short' : 'assistant.error.rateLimited')}</Alert>}
          <Field label={t('assistant.label')} htmlFor="text" hint={t('assistant.privacy')}>
            <Textarea
              id="text"
              name="text"
              rows={4}
              required
              minLength={3}
              maxLength={MAX_REQUEST_LENGTH}
              defaultValue={actionData?.text ?? ''}
              placeholder={t('assistant.placeholder')}
              aria-describedby="text-hint"
            />
          </Field>
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t('assistant.near')} htmlFor="near" optional>
              <Input id="near" name="near" defaultValue={actionData?.near ?? ''} maxLength={60} autoComplete="postal-code" className="w-48" />
            </Field>
            <Button type="submit" size="lg" disabled={busy}>
              {busy ? t('assistant.thinking') : t('assistant.submit')}
            </Button>
          </div>
        </Form>
      </Card>

      {result?.kind === 'suggestions' && <Suggestions result={result} near={actionData?.near ?? ''} specialties={loaderData.specialties} />}

      <p className="text-xs text-ink-3">{t('assistant.notAdvice')}</p>
    </div>
  )
}

const EMERGENCY_TEXT: Record<EmergencyKind, { title: MessageKey; body: MessageKey }> = {
  emergency: { title: 'assistant.emergency.title', body: 'assistant.emergency.call911' },
  crisis: { title: 'assistant.crisis.title', body: 'assistant.crisis.body' },
  poison: { title: 'assistant.poison.title', body: 'assistant.poison.body' },
}

function EmergencyBox({ signs }: { signs: EmergencyKind[] }) {
  const { t } = useI18n()
  return (
    <section role="alert" className="space-y-4 rounded-xl border-2 border-emergency bg-error-soft p-5">
      {signs.map((kind) => (
        <div key={kind} className="space-y-1">
          <h2 className="text-lg font-bold text-emergency">{t(EMERGENCY_TEXT[kind].title)}</h2>
          <p className="text-ink-1">{t(EMERGENCY_TEXT[kind].body)}</p>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <a href="tel:911" className="rounded-lg bg-emergency px-4 py-2 font-bold text-white">
          911
        </a>
        {signs.includes('crisis') && (
          <a href="tel:988" className="rounded-lg border border-emergency px-4 py-2 font-semibold text-emergency">
            988
          </a>
        )}
        {signs.includes('poison') && (
          <a href="tel:18004635060" className="rounded-lg border border-emergency px-4 py-2 font-semibold text-emergency">
            1 800 463-5060
          </a>
        )}
        <a href="tel:811" className="rounded-lg border border-line bg-surface-1 px-4 py-2 font-semibold">
          811
        </a>
      </div>
      <p className="text-sm text-ink-2">{t('assistant.emergency.unsure')}</p>
    </section>
  )
}

function Suggestions({ result, near, specialties }: { result: Extract<AssistantResult, { kind: 'suggestions' }>; near: string; specialties: Specialty[] }) {
  const { t, locale } = useI18n()
  const chosen = result.codes.map((code) => specialties.find((s) => s.code === code)).filter((s): s is Specialty => Boolean(s))
  const findLink = (code: string) => `/find?${new URLSearchParams({ service: code, ...(near ? { near } : {}) })}`

  return (
    <section className="space-y-4" aria-live="polite">
      <SectionTitle>{t('assistant.result.title')}</SectionTitle>
      {result.urgency === 'soon' && <Alert tone="warning">{t('assistant.result.soon')}</Alert>}
      {result.explanation && <p>{result.explanation}</p>}

      {chosen.length === 0 ? (
        <Alert tone="info">{t('assistant.result.none')}</Alert>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {chosen.map((s) => (
            <Card as="li" key={s.code} className="space-y-2">
              <h3 className="font-display text-lg">{specialtyName(s, locale)}</h3>
              <p className="text-sm text-ink-2">{specialtyDescription(s, locale)}</p>
              {s.requires_referral && <Badge tone="warning">{t('assistant.result.referral')}</Badge>}
              <div>
                <ButtonLink to={findLink(s.code)} size="sm">
                  {t('assistant.result.find')}
                </ButtonLink>
              </div>
            </Card>
          ))}
        </ul>
      )}

      {result.followUp && <p className="text-sm text-ink-2">{t('assistant.result.followUp', { question: result.followUp })}</p>}
      <p className="text-xs text-ink-3">{t(result.source === 'ai' ? 'assistant.source.ai' : 'assistant.source.keywords')}</p>
      <p className="text-xs">
        <Link to="/info/professionals" className="text-accent-strong hover:underline">
          {t('info.professionals.title')}
        </Link>
      </p>
    </section>
  )
}
