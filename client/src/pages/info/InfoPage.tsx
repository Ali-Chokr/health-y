import { Form, Link } from 'react-router'
import type { Route } from './+types/InfoPage'
import { supabaseContext } from '@/features/auth/auth.server'
import { filterByQuery, listMedications, listTopics } from '@/features/info/info.server'
import { localeContext } from '@/i18n/locale.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Card, EmptyState, PageHeader, SectionTitle } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'info.title', { descriptionKey: 'info.meta.description' })

export async function loader({ url, context }: Route.LoaderArgs) {
  const supabase = context.get(supabaseContext)
  const locale = context.get(localeContext)
  const q = url.searchParams.get('q')?.trim().slice(0, 80) || undefined
  const [topics, medications] = await Promise.all([listTopics(supabase, locale), listMedications(supabase, locale)])
  return { q, topics: filterByQuery(topics, q), medications: filterByQuery(medications, q) }
}

export default function InfoPage({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  const { q, topics, medications } = loaderData
  const nothing = q && topics.length === 0 && medications.length === 0

  return (
    <div className="space-y-8">
      <PageHeader title={t('info.title')} description={t('info.lead')} />

      <Form method="get" role="search" className="flex max-w-xl gap-2">
        <label htmlFor="info-q" className="sr-only">
          {t('info.search.label')}
        </label>
        <Input id="info-q" name="q" type="search" defaultValue={q ?? ''} placeholder={t('info.search.placeholder')} />
        <Button type="submit">{t('info.search.submit')}</Button>
      </Form>

      {q && <p className="font-medium">{t('info.search.results', { q })}</p>}
      {nothing && <EmptyState title={t('info.search.none')} />}

      {!q && (
        <Card className="flex flex-wrap items-center justify-between gap-4 border-accent/30 bg-accent-soft/40">
          <div className="space-y-1">
            <SectionTitle>{t('info.professionals.title')}</SectionTitle>
            <p className="text-sm text-ink-2">{t('info.professionals.lead')}</p>
          </div>
          <ButtonLink to="/info/professionals" variant="outline">
            {t('info.professionals.cta')}
          </ButtonLink>
        </Card>
      )}

      {topics.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>{t('info.topics.title')}</SectionTitle>
          <ul className="grid gap-3 md:grid-cols-2">
            {topics.map((topic) => (
              <li key={topic.slug}>
                <Link
                  to={`/info/topics/${topic.slug}`}
                  className="block h-full rounded-xl border border-line bg-surface-1 p-4 transition-colors hover:border-accent"
                >
                  <span className="block font-display text-lg">{topic.title}</span>
                  <span className="mt-1 block text-sm text-ink-2">{topic.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {medications.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>{t('info.medications.title')}</SectionTitle>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {medications.map((medication) => (
              <li key={medication.slug}>
                <Link to={`/info/medications/${medication.slug}`} className="block rounded-lg border border-line bg-surface-1 px-4 py-3 hover:border-accent">
                  <span className="block font-medium">{medication.name}</span>
                  {medication.description && <span className="block text-xs text-ink-2">{medication.description}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
