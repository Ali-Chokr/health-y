import { NavLink, Outlet } from 'react-router'
import type { Route } from './+types/AdminLayout'
import { requireAdmin } from '@/features/auth/auth.server'
import { useI18n } from '@/i18n/context'
import { PageHeader } from '@/components/ui/Card'
import type { MessageKey } from '@/i18n/messages'

export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdmin({ url, context })
  return null
}

export function shouldRevalidate() {
  return true
}

const TABS: { to: string; label: MessageKey }[] = [
  { to: '/admin/reports', label: 'admin.nav.reports' },
  { to: '/admin/claims', label: 'admin.nav.claims' },
]

export default function AdminLayout() {
  const { t } = useI18n()
  return (
    <div className="space-y-6">
      <PageHeader title={t('admin.title')} />
      <nav className="flex gap-1 border-b border-line">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              `-mb-px border-b-2 px-3 py-2 text-sm font-medium ${isActive ? 'border-accent text-accent-strong' : 'border-transparent text-ink-2 hover:text-ink-1'}`
            }
          >
            {t(tab.label)}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  )
}
