import { redirect } from 'react-router'
import type { Route } from './+types/redirect'

/** Old URLs that moved. */
const MOVED: Record<string, string> = {
  '/dashboard': '/me',
}

export function loader({ url }: Route.LoaderArgs) {
  throw redirect(MOVED[url.pathname] ?? '/', 301)
}
