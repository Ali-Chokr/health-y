import { Link } from 'react-router'
import type { Route } from './+types/PortalOverviewPage'
import { listPortalAppointments, listProviderSlots, requireMember } from '@/features/portal/portal.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { PluralKey } from '@/i18n/translator'
import { zonedDateString } from '@/utils/time'
import { Card } from '@/components/ui/Card'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'portal.title')

export async function loader({ params, url, context }: Route.LoaderArgs) {
  const { supabase } = await requireMember({ url, context, providerId: params.providerId })
  const [appointments, slots] = await Promise.all([
    listPortalAppointments(supabase, params.providerId),
    listProviderSlots(supabase, params.providerId),
  ])
  const today = zonedDateString(new Date())
  return {
    providerId: params.providerId,
    pending: appointments.filter((a) => a.status === 'requested').length,
    today: appointments.filter((a) => a.status === 'confirmed' && zonedDateString(new Date(a.starts_at)) === today).length,
    openSlots: slots.filter((s) => s.status === 'open').length,
  }
}

export default function PortalOverviewPage({ loaderData }: Route.ComponentProps) {
  const { tp } = useI18n()
  const { providerId, pending, today, openSlots } = loaderData
  const stats: { count: number; label: PluralKey; to: string; highlight?: boolean }[] = [
    { count: pending, label: 'portal.overview.pending', to: `/portal/${providerId}/bookings`, highlight: pending > 0 },
    { count: today, label: 'portal.overview.today', to: `/portal/${providerId}/bookings` },
    { count: openSlots, label: 'portal.overview.openSlots', to: `/portal/${providerId}/slots` },
  ]

  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {stats.map((stat) => (
        <li key={stat.label}>
          <Link to={stat.to}>
            <Card className={`h-full transition-colors hover:border-accent ${stat.highlight ? 'border-accent bg-accent-soft/40' : ''}`}>
              <p className="font-display text-3xl">{stat.count}</p>
              <p className="text-sm text-ink-2">{tp(stat.label, stat.count)}</p>
            </Card>
          </Link>
        </li>
      ))}
    </ul>
  )
}
