import { Form, Link, NavLink, Outlet, useLocation, useRouteLoaderData } from 'react-router'
import { useAuth } from '@/features/auth/useAuth'
import { useI18n } from '@/i18n/context'
import { otherLocale } from '@/i18n/config'
import type { MessageKey } from '@/i18n/messages'
import { Button, ButtonLink } from '@/components/ui/Button'
import type { RootLoaderData } from '@/root'

type NavItem = { to: string; label: MessageKey; show: boolean; badge?: number }

export default function Layout() {
  const { t, tp, locale } = useI18n()
  const { user } = useAuth()
  const root = useRouteLoaderData('root') as RootLoaderData | undefined
  const account = root?.account
  const location = useLocation()
  const here = `${location.pathname}${location.search}`

  const items: NavItem[] = [
    { to: '/find', label: 'nav.find', show: true },
    { to: '/info', label: 'nav.info', show: true },
    { to: '/me', label: 'nav.me', show: user !== null, badge: account?.unreadNotifications },
    { to: '/portal', label: 'nav.portal', show: (account?.portalProviderCount ?? 0) > 0 },
    { to: '/admin', label: 'nav.admin', show: account?.isAdmin === true },
  ]

  return (
    <div className="flex min-h-screen flex-col">
      {root?.demo && (
        <div role="note" className="border-b border-warning/30 bg-warning-soft text-sm text-warning">
          <p className="mx-auto max-w-5xl px-4 py-2">
            {t('demo.banner')}{' '}
            <Link to="/demo/inbox" className="font-semibold underline underline-offset-2">
              {t('demo.banner.inbox')}
            </Link>
          </p>
        </div>
      )}
      <header className="border-b border-line bg-surface-1">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 rounded-md" aria-label={t('nav.home')}>
            <img src="/health-y-logo.png" alt="" className="h-8 w-8 object-contain" />
            <span className="font-display text-xl text-accent-strong">{t('app.name')}</span>
          </Link>

          <nav aria-label={t('nav.menu')} className="order-3 -mx-1 w-full overflow-x-auto sm:order-none sm:mx-0 sm:w-auto">
            <ul className="flex gap-1 whitespace-nowrap">
              {items
                .filter((item) => item.show)
                .map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      className={({ isActive }) =>
                        `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                          isActive ? 'bg-accent-soft text-accent-strong' : 'text-ink-2 hover:bg-surface-2 hover:text-ink-1'
                        }`
                      }
                    >
                      {t(item.label)}
                      {item.badge ? (
                        <span
                          className="rounded-full bg-accent px-1.5 text-xs leading-5 text-white"
                          aria-label={tp('nav.unread', item.badge)}
                        >
                          {item.badge}
                        </span>
                      ) : null}
                    </NavLink>
                  </li>
                ))}
            </ul>
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <Form method="post" action="/lang">
              <input type="hidden" name="lang" value={otherLocale(locale)} />
              <input type="hidden" name="redirectTo" value={here} />
              <Button type="submit" variant="ghost" size="sm" lang={otherLocale(locale)} aria-label={t('lang.otherLabel')}>
                {t('lang.other')}
              </Button>
            </Form>
            {user ? (
              <Form method="post" action="/auth/sign-out">
                <Button type="submit" variant="outline" size="sm">
                  {t('nav.signOut')}
                </Button>
              </Form>
            ) : (
              <ButtonLink to={`/auth?redirectTo=${encodeURIComponent(here)}`} size="sm">
                {t('nav.signIn')}
              </ButtonLink>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-line bg-surface-1">
        <div className="mx-auto max-w-5xl space-y-1 px-4 py-6 text-sm text-ink-2">
          <p>
            <strong className="text-emergency">{t('footer.emergency')}</strong> {t('footer.infoSante')}
          </p>
          <p>
            {t('footer.disclaimer')} {t('footer.demo')}
          </p>
        </div>
      </footer>
    </div>
  )
}
