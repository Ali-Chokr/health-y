import { Form, Link } from 'react-router'
import type { Route } from './+types/SavedPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import { listSavedProviders, setSaved } from '@/features/me/me.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { Button } from '@/components/ui/Button'
import { Card, EmptyState } from '@/components/ui/Card'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'me.saved.title')

export async function loader({ url, context }: Route.LoaderArgs) {
  requireUser({ url, context })
  return { saved: await listSavedProviders(context.get(supabaseContext)) }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const user = requireUser({ url, context })
  const form = await request.formData()
  await setSaved(context.get(supabaseContext), user.id, String(form.get('provider_id') ?? ''), false)
  return { ok: true }
}

export default function SavedPage({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  const saved = loaderData.saved.filter((s) => s.provider)

  if (saved.length === 0) return <EmptyState title={t('me.saved.empty')}>{t('me.saved.emptyHint')}</EmptyState>

  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {saved.map(({ provider }) => (
        <Card as="li" key={provider!.id} className="flex items-start justify-between gap-3">
          <div>
            <Link to={`/providers/${provider!.id}`} className="font-display text-lg hover:underline">
              {provider!.name}
            </Link>
            <p className="text-sm text-ink-2">{t(`directory.type.${provider!.type}` as MessageKey)}</p>
            <p className="text-sm text-ink-2">{provider!.address}</p>
            {provider!.phone && (
              <a href={`tel:${provider!.phone}`} className="text-sm text-accent-strong hover:underline">
                {provider!.phone}
              </a>
            )}
          </div>
          <Form method="post">
            <input type="hidden" name="provider_id" value={provider!.id} />
            <Button type="submit" variant="ghost" size="sm">
              {t('me.saved.remove')}
            </Button>
          </Form>
        </Card>
      ))}
    </ul>
  )
}
