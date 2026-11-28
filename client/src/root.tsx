import type { ReactNode } from 'react'
import { Links, Meta, Outlet, Scripts, ScrollRestoration, isRouteErrorResponse, useRouteLoaderData } from 'react-router'
import type { Route } from './+types/root'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { authMiddleware, supabaseContext, userContext } from '@/features/auth/auth.server'
import { getAccountSummary, type AccountSummary } from '@/features/auth/account.server'
import { isDemo } from '@/utils/env.server'
import { I18nProvider } from '@/i18n/I18nProvider'
import { DEFAULT_LOCALE, INTL_LOCALES } from '@/i18n/config'
import { localeContext, localeMiddleware } from '@/i18n/locale.server'
import { createTranslator } from '@/i18n/translator'
import '@fontsource-variable/fraunces'
import './styles/globals.css'

// Server only, once per request: pick the language, verify the session.
export const middleware: Route.MiddlewareFunction[] = [localeMiddleware, authMiddleware]

export async function loader({ context }: Route.LoaderArgs) {
  const user = context.get(userContext)
  const account: AccountSummary | null = user ? await getAccountSummary(context.get(supabaseContext)) : null
  return { user, account, locale: context.get(localeContext), demo: isDemo() }
}

export type RootLoaderData = Awaited<ReturnType<typeof loader>>

export const meta: Route.MetaFunction = () => [{ title: 'Health-y' }]

/** The HTML document around every page, including error pages. */
export function Layout({ children }: { children: ReactNode }) {
  const data = useRouteLoaderData('root') as RootLoaderData | undefined
  const locale = data?.locale ?? DEFAULT_LOCALE

  return (
    <html lang={INTL_LOCALES[locale]}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <Meta />
        <Links />
      </head>
      <body className="min-h-screen bg-surface-0 font-sans text-ink-1 antialiased">
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

export default function App({ loaderData }: Route.ComponentProps) {
  return (
    <I18nProvider locale={loaderData.locale}>
      <AuthProvider user={loaderData.user}>
        <Outlet />
      </AuthProvider>
    </I18nProvider>
  )
}

/** Last-resort error page, shown when something fails outside a route's own handling. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const data = useRouteLoaderData('root') as RootLoaderData | undefined
  const { t } = createTranslator(data?.locale ?? DEFAULT_LOCALE)
  const notFound = isRouteErrorResponse(error) && error.status === 404
  const details = !notFound && import.meta.env.DEV && error instanceof Error ? error.message : null

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col justify-center gap-3 px-4">
      <h1 className="font-display text-3xl">{t(notFound ? 'error.notFound.title' : 'error.title')}</h1>
      <p className="text-ink-2">{t(notFound ? 'error.notFound.body' : 'error.body')}</p>
      {details && <pre className="overflow-x-auto rounded bg-surface-2 p-3 text-xs">{details}</pre>}
      <a href="/" className="font-medium text-accent-strong hover:underline">
        {t('error.goHome')}
      </a>
    </main>
  )
}
