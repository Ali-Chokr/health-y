import { Form, Link } from 'react-router'
import type { Route } from './+types/NotificationsPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import { listNotifications, markAllNotificationsRead } from '@/features/me/me.server'
import { describeNotification } from '@/features/notifications/notifications'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import { Button } from '@/components/ui/Button'
import { Badge, Card, EmptyState } from '@/components/ui/Card'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'me.notifications.title')

export async function loader({ url, context }: Route.LoaderArgs) {
  requireUser({ url, context })
  return { notifications: await listNotifications(context.get(supabaseContext)) }
}

export async function action({ url, context }: Route.ActionArgs) {
  requireUser({ url, context })
  await markAllNotificationsRead(context.get(supabaseContext))
  return { ok: true }
}

export default function NotificationsPage({ loaderData }: Route.ComponentProps) {
  const i18n = useI18n()
  const { t, dateTime } = i18n
  const { notifications } = loaderData
  const unread = notifications.some((n) => !n.read_at)

  return (
    <div className="space-y-4">
      {unread && (
        <Form method="post">
          <Button type="submit" variant="outline" size="sm">
            {t('me.notifications.markAll')}
          </Button>
        </Form>
      )}
      {notifications.length === 0 ? (
        <EmptyState title={t('me.notifications.empty')} />
      ) : (
        <ul className="space-y-2">
          {notifications.map((n) => {
            const { text, href } = describeNotification(n, i18n)
            return (
              <Card as="li" key={n.id} className={`flex flex-wrap items-center justify-between gap-2 ${n.read_at ? '' : 'border-accent/40'}`}>
                <Link to={href} className="hover:underline">
                  {text}
                </Link>
                <span className="flex items-center gap-2 text-xs text-ink-3">
                  {!n.read_at && <Badge tone="accent">{t('me.notifications.unread')}</Badge>}
                  {dateTime(n.created_at)}
                </span>
              </Card>
            )
          })}
        </ul>
      )}
    </div>
  )
}
