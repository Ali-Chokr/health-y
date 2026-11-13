import { Form, Link, useSearchParams } from 'react-router'
import type { Route } from './+types/HomePage'
import { supabaseContext } from '@/features/auth/auth.server'
import { listSpecialties } from '@/features/directory/directory.server'
import { specialtyDescription, specialtyName } from '@/features/directory/directory'
import { SearchForm } from '@/features/directory/components/SearchForm'
import { useAuth } from '@/features/auth/useAuth'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Textarea } from '@/components/ui/Field'
import { Alert, Card, SectionTitle } from '@/components/ui/Card'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, null, { descriptionKey: 'home.meta.description' })

export async function loader({ context }: Route.LoaderArgs) {
  const specialties = await listSpecialties(context.get(supabaseContext))
  const popular = specialties
    .filter((s) => s.popular_rank !== null)
    .sort((a, b) => (a.popular_rank ?? 0) - (b.popular_rank ?? 0))
  return { specialties, popular }
}

export default function HomePage({ loaderData }: Route.ComponentProps) {
  const { t, locale } = useI18n()
  const { isAuthenticated } = useAuth()
  const [searchParams] = useSearchParams()
  const { specialties, popular } = loaderData

  return (
    <div className="space-y-10">
      {searchParams.get('deleted') === '1' && <Alert tone="success">{t('me.privacy.deleted')}</Alert>}
      <section className="space-y-5 pt-2">
        <div className="space-y-3">
          <h1 className="max-w-3xl font-display text-4xl tracking-tight sm:text-5xl">{t('home.title')}</h1>
          <p className="max-w-2xl text-lg text-ink-2">{t('home.lead')}</p>
        </div>
        <Card className="p-5 sm:p-6">
          <SearchForm specialties={specialties} />
        </Card>
      </section>

      {popular.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>{t('home.popular')}</SectionTitle>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {popular.map((s) => (
              <li key={s.code}>
                <Link
                  to={`/find?service=${s.code}`}
                  className="block h-full rounded-xl border border-line bg-surface-1 p-4 transition-colors hover:border-accent hover:bg-accent-soft/40"
                >
                  <span className="block font-medium text-ink-1">{specialtyName(s, locale)}</span>
                  <span className="mt-1 line-clamp-2 block text-xs text-ink-2">{specialtyDescription(s, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Card className="space-y-3 border-accent/40">
        <SectionTitle>{t('home.assistant.title')}</SectionTitle>
        <p className="text-ink-2">{t('home.assistant.body')}</p>
        <Form method="post" action="/assistant" className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <label htmlFor="assistant-text" className="sr-only">
            {t('assistant.label')}
          </label>
          <Textarea id="assistant-text" name="text" rows={2} required minLength={3} maxLength={600} placeholder={t('assistant.placeholder')} />
          <Button type="submit" className="shrink-0">
            {t('assistant.submit')}
          </Button>
        </Form>
        <p className="text-xs text-ink-3">{t('assistant.privacy')}</p>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <SectionTitle>{t('home.info.title')}</SectionTitle>
          <p className="text-ink-2">{t('home.info.body')}</p>
          <ButtonLink to="/info" variant="outline">
            {t('home.info.cta')}
          </ButtonLink>
        </Card>

        <Card className="space-y-3">
          <SectionTitle>{t('home.account.title')}</SectionTitle>
          <ul className="list-disc space-y-1 pl-5 text-ink-2">
            <li>{t('home.account.reminders')}</li>
            <li>{t('home.account.booking')}</li>
            <li>{t('home.account.renewals')}</li>
          </ul>
          <ButtonLink to={isAuthenticated ? '/me' : '/auth?mode=signup'} variant="outline">
            {t(isAuthenticated ? 'home.account.ctaSignedIn' : 'home.account.cta')}
          </ButtonLink>
        </Card>
      </div>

      <section className="rounded-xl border border-red-200 bg-error-soft/60 p-5">
        <p className="font-semibold text-emergency">{t('home.emergency.title')}</p>
        <p className="mt-1 text-ink-1">{t('home.emergency.body')}</p>
        <p className="mt-1 text-ink-2">{t('home.emergency.811')}</p>
      </section>
    </div>
  )
}
