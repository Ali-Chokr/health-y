import { data, Link } from 'react-router'
import type { Route } from './+types/TopicPage'
import { supabaseContext } from '@/features/auth/auth.server'
import { getTopic } from '@/features/info/info.server'
import { listSpecialties } from '@/features/directory/directory.server'
import { specialtyDescription, specialtyName } from '@/features/directory/directory'
import { localeContext } from '@/i18n/locale.server'
import { localeFromMatches } from '@/i18n/meta'
import { createTranslator } from '@/i18n/translator'
import { useI18n } from '@/i18n/context'
import { Alert, Card, SectionTitle } from '@/components/ui/Card'
import { linkClasses } from '@/components/ui/styles'

export async function loader({ params, context }: Route.LoaderArgs) {
  const supabase = context.get(supabaseContext)
  const [topic, specialties] = await Promise.all([
    getTopic(supabase, params.slug, context.get(localeContext)),
    listSpecialties(supabase),
  ])
  if (!topic) throw data(null, { status: 404 })
  return { topic, specialties: specialties.filter((s) => topic.specialty_codes.includes(s.code)) }
}

export const meta: Route.MetaFunction = ({ data: page, matches }) => {
  const { t } = createTranslator(localeFromMatches(matches))
  if (!page) return [{ title: t('error.notFound.title') }]
  return [{ title: `${page.topic.title} · ${t('info.title')} · ${t('app.name')}` }, { name: 'description', content: page.topic.summary }]
}

export default function TopicPage({ loaderData }: Route.ComponentProps) {
  const { t, date, locale } = useI18n()
  const { topic, specialties } = loaderData

  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <Link to="/info" className={`${linkClasses} text-sm`}>
        ← {t('info.title')}
      </Link>

      <header className="space-y-3">
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">{topic.title}</h1>
        <p className="text-lg text-ink-2">{topic.summary}</p>
      </header>

      {topic.source === 'synthetic' && <Alert tone="warning">{t('topic.demo')}</Alert>}

      <div className="space-y-4 leading-relaxed">
        {topic.body.split(/\n\s*\n/).map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
      </div>

      {topic.when_to_consult && (
        <Card className="space-y-2">
          <SectionTitle>{t('topic.whenToConsult')}</SectionTitle>
          <p>{topic.when_to_consult}</p>
        </Card>
      )}

      {topic.red_flags.length > 0 && (
        <section className="rounded-xl border border-red-200 bg-error-soft/60 p-5">
          <h2 className="font-semibold text-emergency">{t('topic.redFlags')}</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {topic.red_flags.map((flag) => (
              <li key={flag}>{flag}</li>
            ))}
          </ul>
        </section>
      )}

      {specialties.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>{t('topic.whoCanHelp')}</SectionTitle>
          <ul className="grid gap-3 sm:grid-cols-2">
            {specialties.map((s) => (
              <li key={s.code}>
                <Link to={`/find?service=${s.code}`} className="block h-full rounded-xl border border-line bg-surface-1 p-4 hover:border-accent">
                  <span className="block font-medium">{specialtyName(s, locale)} →</span>
                  <span className="mt-1 block text-sm text-ink-2">{specialtyDescription(s, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="space-y-1 border-t border-line pt-4 text-sm text-ink-3">
        <p>{t('topic.disclaimer')}</p>
        {topic.reviewed_at && <p>{t('topic.reviewed', { date: date(topic.reviewed_at) })}</p>}
      </footer>
    </article>
  )
}
