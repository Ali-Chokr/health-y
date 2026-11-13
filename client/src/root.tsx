import type { ReactNode } from 'react'
import { Links, Meta, Outlet, Scripts, ScrollRestoration, isRouteErrorResponse } from 'react-router'
import type { Route } from './+types/root'
import { AppProviders } from '@/components/providers/AppProviders'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { authMiddleware, userContext } from '@/features/auth/auth.server'
import layout from '@/components/Layout.module.css'
import typography from '@/styles/typography.module.css'
import './styles/globals.css'

// Server only: verifies the session once per request and shares the user with every route.
export const middleware: Route.MiddlewareFunction[] = [authMiddleware]

export function loader({ context }: Route.LoaderArgs) {
  return { user: context.get(userContext) }
}

export const meta: Route.MetaFunction = () => [{ title: 'Health-y' }]

/** The HTML document around every page, including error pages. */
export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

export default function App({ loaderData }: Route.ComponentProps) {
  return (
    <AppProviders>
      <AuthProvider user={loaderData.user}>
        <Outlet />
      </AuthProvider>
    </AppProviders>
  )
}

/** Last-resort error page, shown when something fails outside a route's own handling. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = 'Something went wrong'
  let message = 'An unexpected error occurred. Please try again.'

  if (isRouteErrorResponse(error)) {
    title = error.status === 404 ? 'Page not found' : `Error ${error.status}`
    message = error.status === 404 ? "The page you're looking for doesn't exist." : error.statusText || message
  } else if (import.meta.env.DEV && error instanceof Error) {
    message = error.message
  }

  return (
    <main className={layout.pageCenter}>
      <section>
        <h1 className={typography.h1}>{title}</h1>
        <p>{message}</p>
        <a href="/">Go to the home page</a>
      </section>
    </main>
  )
}
