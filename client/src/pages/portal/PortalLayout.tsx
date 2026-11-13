import { Link, NavLink, Outlet, data } from 'react-router'
import type { Route } from './+types/PortalLayout'
import { requireMember } from '@/features/portal/portal.server'
import { getProviderDetail } from '@/features/directory/directory.server'
import { useI18n } from '@/i18n/context'
import type { MessageKey } from '@/i18n/messages'
import { PageHeader } from '@/components/ui/Card'
import { linkClasses } from '@/components/ui/styles'

export async function loader({ params, url, context }: Route.LoaderArgs) {
  const { supabase, role } = await requireMember({ url, context, providerId: params.providerId })
  const detail = await getProviderDetail(supabase, params.providerId)
  if (!detail) throw data(null, { status: 404 })
  return { provider: detail.provider, role }
}

// Re-check membership on every navigation inside the portal.
export function shouldRevalidate() {
  return true
}

export default function PortalLayout({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  const { provider } = loaderData
  const base = `/portal/${provider.id}`
  const tabs: { to: string; label: MessageKey; end?: boolean }[] = [
    { to: base, label: 'portal.tabs.overview', end: true },
    { to: `${base}/bookings`, label: 'portal.tabs.bookings' },
    { to: `${base}/slots`, label: 'portal.tabs.slots' },
    { to: `${base}/requests`, label: 'portal.tabs.requests' },
    ...(provider.type === 'pharmacy' ? [{ to: `${base}/orders`, label: 'portal.tabs.orders' as MessageKey }] : []),
    { to: `${base}/listing`, label: 'portal.tabs.listing' },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title={provider.name}
        description={t('portal.title')}
        actions={
          <Link to={`/providers/${provider.id}`} className={`${linkClasses} text-sm`}>
            {t('portal.viewListing')} →
          </Link>
        }
      />
      <nav aria-label={t('portal.tabs.label')} className="-mx-4 overflow-x-auto px-4">
        <ul className="flex min-w-max gap-1 border-b border-line">
          {tabs.map((tab) => (
            <li key={tab.to}>
              <NavLink
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  `-mb-px inline-block border-b-2 px-3 py-2 text-sm font-medium ${
                    isActive ? 'border-accent text-accent-strong' : 'border-transparent text-ink-2 hover:text-ink-1'
                  }`
                }
              >
                {t(tab.label)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  )
}
