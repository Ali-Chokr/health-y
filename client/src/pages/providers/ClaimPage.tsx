import { Form, Link, data, useNavigation } from 'react-router'
import type { Route } from './+types/ClaimPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import { claimInput, getMyClaim, submitClaim } from '@/features/claims/claims.server'
import { getProviderDetail } from '@/features/directory/directory.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Alert, Card } from '@/components/ui/Card'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { linkClasses } from '@/components/ui/styles'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'portal.title')

export async function loader({ params, url, context }: Route.LoaderArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const detail = await getProviderDetail(supabase, params.id)
  if (!detail) throw data(null, { status: 404 })
  const [claim, membership] = await Promise.all([
    getMyClaim(supabase, user.id, params.id),
    supabase.from('provider_members').select('role').eq('provider_id', params.id).eq('user_id', user.id).maybeSingle(),
  ])
  return { provider: detail.provider, claim, isMember: Boolean(membership.data) }
}

export async function action({ request, params, url, context }: Route.ActionArgs) {
  requireUser({ url, context })
  const parsed = claimInput.safeParse(Object.fromEntries(await request.formData()))
  if (!parsed.success) return data({ ok: false, invalid: true }, { status: 400 })
  await submitClaim(context.get(supabaseContext), params.id, parsed.data)
  return { ok: true, invalid: false }
}

export default function ClaimPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useI18n()
  const navigation = useNavigation()
  const { provider, claim, isMember } = loaderData
  const pending = claim?.status === 'pending'

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link to={`/providers/${provider.id}`} className={`${linkClasses} text-sm`}>
        ← {provider.name}
      </Link>
      <Card className="space-y-4 p-6">
        <h1 className="font-display text-2xl">{t('claim.title', { provider: provider.name })}</h1>
        <p className="text-ink-2">{t('claim.lead')}</p>

        {isMember ? (
          <div className="space-y-3">
            <Alert tone="success">{t('claim.alreadyMember')}</Alert>
            <ButtonLink to={`/portal/${provider.id}`}>{t('claim.openPortal')}</ButtonLink>
          </div>
        ) : actionData?.ok ? (
          <Alert tone="success">{t('claim.sent')}</Alert>
        ) : pending ? (
          <Alert tone="info">{t('claim.pending')}</Alert>
        ) : (
          <Form method="post" className="grid gap-4 sm:grid-cols-2">
            {actionData?.invalid && (
              <Alert tone="error" className="sm:col-span-2">
                {t('common.error.invalid')}
              </Alert>
            )}
            <Field label={t('claim.contactName')} htmlFor="contact_name">
              <Input id="contact_name" name="contact_name" required minLength={2} maxLength={120} autoComplete="name" />
            </Field>
            <Field label={t('claim.roleTitle')} htmlFor="role_title">
              <Input id="role_title" name="role_title" required minLength={2} maxLength={120} placeholder={t('claim.roleTitlePlaceholder')} />
            </Field>
            <Field label={t('claim.order')} htmlFor="professional_order" optional>
              <Input id="professional_order" name="professional_order" maxLength={120} />
            </Field>
            <Field label={t('claim.permit')} htmlFor="permit_number" optional>
              <Input id="permit_number" name="permit_number" maxLength={40} />
            </Field>
            <Field label={t('claim.phone')} htmlFor="phone" optional>
              <Input id="phone" name="phone" type="tel" maxLength={30} autoComplete="tel" />
            </Field>
            <Field label={t('claim.message')} htmlFor="message" optional className="sm:col-span-2">
              <Textarea id="message" name="message" rows={3} maxLength={1000} />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={navigation.state === 'submitting'}>
                {t('claim.submit')}
              </Button>
            </div>
          </Form>
        )}
      </Card>
    </div>
  )
}
