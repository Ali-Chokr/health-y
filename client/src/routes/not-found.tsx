import { data } from 'react-router'
import type { Route } from './+types/not-found'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import { ButtonLink } from '@/components/ui/Button'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'error.notFound.title')

// A real 404 status (instead of redirecting home) so search engines don't index unknown URLs.
export function loader() {
  return data(null, { status: 404 })
}

export default function NotFound() {
  const { t } = useI18n()
  return (
    <section className="mx-auto max-w-xl space-y-3 py-10">
      <h1 className="font-display text-3xl">{t('error.notFound.title')}</h1>
      <p className="text-ink-2">{t('error.notFound.body')}</p>
      <ButtonLink to="/" variant="outline">
        {t('error.goHome')}
      </ButtonLink>
    </section>
  )
}
