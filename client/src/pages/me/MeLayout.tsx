import { NavLink, Outlet } from 'react-router'
import { useI18n } from '@/i18n/context'
import { useAuth } from '@/features/auth/useAuth'
import type { MessageKey } from '@/i18n/messages'
import { PageHeader } from '@/components/ui/Card'

const TABS: { to: string; label: MessageKey; end?: boolean }[] = [
  { to: '/me', label: 'me.tabs.overview', end: true },
  { to: '/me/prescriptions', label: 'me.tabs.prescriptions' },
  { to: '/me/appointments', label: 'me.tabs.appointments' },
  { to: '/me/orders', label: 'me.tabs.orders' },
  { to: '/me/saved', label: 'me.tabs.saved' },
  { to: '/me/notifications', label: 'me.tabs.notifications' },
  { to: '/me/privacy', label: 'me.tabs.privacy' },
]

/** Shared header and tabs for every page under /me (the account guard is the parent route). */
export default function MeLayout() {
  const { t } = useI18n()
  const { user } = useAuth()
  return (
    <div className="space-y-6">
      <PageHeader title={t('me.title')} description={user?.email ? t('me.hello', { email: user.email }) : undefined} />
      <nav aria-label={t('me.tabs.label')} className="-mx-4 overflow-x-auto px-4">
        <ul className="flex min-w-max gap-1 border-b border-line">
          {TABS.map((tab) => (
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
