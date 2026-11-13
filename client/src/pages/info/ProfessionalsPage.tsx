import { Link } from 'react-router'
import type { Route } from './+types/ProfessionalsPage'
import { supabaseContext } from '@/features/auth/auth.server'
import { listSpecialties } from '@/features/directory/directory.server'
import { specialtyDescription, specialtyName, type Specialty } from '@/features/directory/directory'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import { Badge, Card, PageHeader, SectionTitle } from '@/components/ui/Card'
import { linkClasses } from '@/components/ui/styles'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'info.professionals.title')

export async function loader({ context }: Route.LoaderArgs) {
  return { specialties: await listSpecialties(context.get(supabaseContext)) }
}

export default function ProfessionalsPage({ loaderData }: Route.ComponentProps) {
  const { t, locale, intlLocale } = useI18n()
  const sorted = [...loaderData.specialties].sort((a, b) => specialtyName(a, locale).localeCompare(specialtyName(b, locale), intlLocale))
  const groups: { title: Parameters<typeof t>[0]; items: Specialty[] }[] = [
    { title: 'info.professionals.professions', items: sorted.filter((s) => s.kind === 'profession') },
    { title: 'info.professionals.services', items: sorted.filter((s) => s.kind === 'service') },
  ]

  return (
    <div className="space-y-8">
      <Link to="/info" className={`${linkClasses} text-sm`}>
        ← {t('info.title')}
      </Link>
      <PageHeader title={t('info.professionals.title')} description={t('info.professionals.lead')} />

      {groups.map((group) => (
        <section key={group.title} className="space-y-3">
          <SectionTitle>{t(group.title)}</SectionTitle>
          <ul className="grid gap-3 md:grid-cols-2">
            {group.items.map((s) => (
              <Card as="li" key={s.code} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-lg">{specialtyName(s, locale)}</h3>
                  <Badge tone={s.requires_referral ? 'warning' : 'success'}>
                    {t(s.requires_referral ? 'info.professionals.referral' : 'info.professionals.noReferral')}
                  </Badge>
                </div>
                <p className="text-sm text-ink-2">{specialtyDescription(s, locale)}</p>
                <Link to={`/find?service=${s.code}`} className={`${linkClasses} text-sm`}>
                  {t('info.professionals.find')} →
                </Link>
              </Card>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
