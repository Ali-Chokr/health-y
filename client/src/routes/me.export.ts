import type { Route } from './+types/me.export'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import { exportMyData } from '@/features/me/me.server'
import { zonedDateString } from '@/utils/time'

/** GET /me/privacy/export: downloads everything we hold about the signed-in user, as JSON. */
export async function loader({ url, context }: Route.LoaderArgs) {
  requireUser({ url, context })
  const body = JSON.stringify(await exportMyData(context.get(supabaseContext)), null, 2)
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="health-y-mes-donnees-${zonedDateString(new Date())}.json"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
