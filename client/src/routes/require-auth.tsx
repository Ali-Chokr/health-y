import { Outlet } from 'react-router'
import type { Route } from './+types/require-auth'
import { requireUser } from '@/features/auth/auth.server'

/**
 * Layout route that protects every page nested under it in routes.ts.
 * Visitors who aren't signed in are redirected to /auth, then brought back.
 */
export function loader({ url, context }: Route.LoaderArgs) {
  requireUser({ url, context })
  return null
}

// Check again on every navigation inside the account area, not only on the first one,
// so an expired session is caught on the next click.
export function shouldRevalidate() {
  return true
}

export default function RequireAuth() {
  return <Outlet />
}
