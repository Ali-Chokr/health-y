import { Form, data, redirect } from 'react-router'
import type { Route } from './+types/PrivacyPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import { listMyAuditEntries } from '@/features/me/me.server'
import { localeContext } from '@/i18n/locale.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import { createTranslator } from '@/i18n/translator'
import type { MessageKey } from '@/i18n/messages'
import { deleteAuthUser } from '@/utils/supabase.admin.server'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Alert, Card, SectionTitle } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'me.privacy.title')

export async function loader({ url, context }: Route.LoaderArgs) {
  requireUser({ url, context })
  return { activity: await listMyAuditEntries(context.get(supabaseContext)) }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const user = requireUser({ url, context })
  const form = await request.formData()
  const { t } = createTranslator(context.get(localeContext))

  if (String(form.get('confirm') ?? '').trim().toUpperCase() !== t('me.privacy.delete.word')) {
    return data({ error: 'mismatch' as const }, { status: 400 })
  }
  const supabase = context.get(supabaseContext)
  const deleted = await deleteAuthUser(user.id)
  if (!deleted) return data({ error: 'notConfigured' as const }, { status: 503 })

  // The account is gone: clear the session cookies too.
  await supabase.auth.signOut({ scope: 'local' })
  throw redirect('/?deleted=1')
}

const AUDIT_LABELS: Record<string, MessageKey> = {
  'prescription.confirmed': 'audit.prescription.confirmed',
}

export default function PrivacyPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t, dateTime } = useI18n()
  const word = t('me.privacy.delete.word')

  return (
    <div className="space-y-6">
      <p className="text-ink-2">{t('me.privacy.lead')}</p>

      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <SectionTitle>{t('me.privacy.export.title')}</SectionTitle>
          <p className="text-sm text-ink-2">{t('me.privacy.export.body')}</p>
        </div>
        <ButtonLink to="/me/privacy/export" reloadDocument variant="outline">
          {t('me.privacy.export.cta')}
        </ButtonLink>
      </Card>

      <Card className="space-y-3">
        <SectionTitle>{t('me.privacy.activity.title')}</SectionTitle>
        <p className="text-sm text-ink-2">{t('me.privacy.activity.body')}</p>
        {loaderData.activity.length === 0 ? (
          <p className="text-sm text-ink-3">{t('me.privacy.activity.empty')}</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {loaderData.activity.map((entry) => (
              <li key={entry.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{AUDIT_LABELS[entry.action] ? t(AUDIT_LABELS[entry.action]!) : t('audit.other', { action: entry.action })}</span>
                <span className="text-ink-3">{dateTime(entry.occurred_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-3 border-red-200">
        <SectionTitle>{t('me.privacy.delete.title')}</SectionTitle>
        <p className="text-sm text-ink-2">{t('me.privacy.delete.body')}</p>
        {actionData?.error === 'mismatch' && <Alert tone="error">{t('me.privacy.delete.mismatch')}</Alert>}
        {actionData?.error === 'notConfigured' && <Alert tone="warning">{t('me.privacy.delete.notConfigured')}</Alert>}
        <Form method="post" className="flex flex-wrap items-end gap-3">
          <Field label={t('me.privacy.delete.confirmLabel', { word })} htmlFor="confirm">
            <Input id="confirm" name="confirm" autoComplete="off" required className="w-48" />
          </Field>
          <Button type="submit" variant="danger">
            {t('me.privacy.delete.cta')}
          </Button>
        </Form>
      </Card>
    </div>
  )
}
