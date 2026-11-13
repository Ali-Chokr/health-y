import { Link, redirect } from 'react-router'
import type { Route } from './+types/PortalIndexPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import { listMyMemberships } from '@/features/portal/portal.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { Card, EmptyState, PageHeader } from '@/components/ui/Card'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'portal.title')

export async function loader({ url, context }: Route.LoaderArgs) {
  const user = requireUser({ url, context })
  const memberships = (await listMyMemberships(context.get(supabaseContext), user.id)).filter((m) => m.provider)
  // Most partners manage one place: go straight to it.
  if (memberships.length === 1) throw redirect(`/portal/${memberships[0]!.provider_id}`)
  return { memberships }
}

export default function PortalIndexPage({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  const { memberships } = loaderData

  return (
    <div className="space-y-6">
      <PageHeader title={t('portal.title')} description={memberships.length ? t('portal.choose') : undefined} />
      {memberships.length === 0 ? (
        <EmptyState title={t('portal.none')}>{t('portal.noneHint')}</EmptyState>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {memberships.map((m) => (
            <Card as="li" key={m.provider_id}>
              <Link to={`/portal/${m.provider_id}`} className="font-display text-lg hover:underline">
                {m.provider!.name}
              </Link>
              <p className="text-sm text-ink-2">{t(`directory.type.${m.provider!.type}` as MessageKey)}</p>
            </Card>
          ))}
        </ul>
      )}
    </div>
  )
}
