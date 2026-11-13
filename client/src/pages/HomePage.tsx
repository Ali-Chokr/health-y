import type { Route } from './+types/HomePage'
import { useAuth } from '@/features/auth/useAuth'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import { ButtonLink } from '@/components/ui/Button'
import { Card, SectionTitle } from '@/components/ui/Card'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, null, { descriptionKey: 'home.meta.description' })

export default function HomePage() {
  const { t } = useI18n()
  const { isAuthenticated } = useAuth()

  return (
    <div className="space-y-10">
      <section className="space-y-4 pt-4">
        <h1 className="max-w-3xl font-display text-4xl tracking-tight sm:text-5xl">{t('home.title')}</h1>
        <p className="max-w-2xl text-lg text-ink-2">{t('home.lead')}</p>
        <ButtonLink to="/find" size="lg">
          {t('home.findCta')}
        </ButtonLink>
      </section>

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
