import { redirect } from 'react-router'
import type { Route } from './+types/redirect'

/** URLs that moved (301: permanently, 302: for now). */
const MOVED: Record<string, [to: string, status: 301 | 302]> = {
  '/dashboard': ['/me', 301],
  '/admin': ['/admin/reports', 302],
}

export function loader({ url }: Route.LoaderArgs) {
  const [to, status] = MOVED[url.pathname.replace(/\/$/, '')] ?? ['/', 302]
  throw redirect(to, status)
}
