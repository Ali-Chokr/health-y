import { data, Link } from 'react-router'
import type { Route } from './+types/MedicationPage'
import { supabaseContext } from '@/features/auth/auth.server'
import { getMedication } from '@/features/info/info.server'
import { localeContext } from '@/i18n/locale.server'
import { localeFromMatches } from '@/i18n/meta'
import { createTranslator } from '@/i18n/translator'
import { useI18n } from '@/i18n/context'
import type { MessageKey } from '@/i18n/messages'
import { ButtonLink } from '@/components/ui/Button'
import { Alert, Badge, Card, SectionTitle } from '@/components/ui/Card'
import { linkClasses } from '@/components/ui/styles'

export async function loader({ params, context }: Route.LoaderArgs) {
  const medication = await getMedication(context.get(supabaseContext), params.slug, context.get(localeContext))
  if (!medication) throw data(null, { status: 404 })
  return { medication }
}

export const meta: Route.MetaFunction = ({ data: page, matches }) => {
  const { t } = createTranslator(localeFromMatches(matches))
  if (!page) return [{ title: t('error.notFound.title') }]
  return [
    { title: `${page.medication.name} · ${t('info.title')} · ${t('app.name')}` },
    ...(page.medication.description ? [{ name: 'description', content: page.medication.description }] : []),
  ]
}

function List({ title, items }: { title: MessageKey; items: string[] }) {
  const { t } = useI18n()
  if (items.length === 0) return null
  return (
    <Card className="space-y-2">
      <SectionTitle>{t(title)}</SectionTitle>
      <ul className="list-disc space-y-1 pl-5">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </Card>
  )
}

export default function MedicationPage({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  const { medication } = loaderData

  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <Link to="/info" className={`${linkClasses} text-sm`}>
        ← {t('info.title')}
      </Link>

      <header className="space-y-3">
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">{medication.name}</h1>
        {medication.description && <p className="text-lg text-ink-2">{medication.description}</p>}
        <div className="flex flex-wrap gap-2">
          {medication.ramq_covered !== null && (
            <Badge tone={medication.ramq_covered ? 'success' : 'neutral'}>
              {t(medication.ramq_covered ? 'medication.ramq.yes' : 'medication.ramq.no')}
            </Badge>
          )}
          {medication.din && <Badge>{t('medication.din', { din: medication.din })}</Badge>}
        </div>
      </header>

      {medication.source === 'synthetic' && <Alert tone="warning">{t('medication.demo')}</Alert>}

      <div className="grid gap-4 md:grid-cols-2">
        <List title="medication.uses" items={medication.common_uses} />
        <List title="medication.sideEffects" items={medication.side_effects} />
        <List title="medication.interactions" items={medication.interactions} />
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p>{t('medication.askPharmacist')}</p>
        <ButtonLink to="/find?service=pharmacy" variant="outline">
          {t('medication.findPharmacy')}
        </ButtonLink>
      </Card>
    </article>
  )
}
