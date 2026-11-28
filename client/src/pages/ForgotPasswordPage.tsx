import { Form, Link, data, useNavigation, useSearchParams } from 'react-router'
import type { Route } from './+types/ForgotPasswordPage'
import { supabaseContext } from '@/features/auth/auth.server'
import { RESET_PATH, toErrorCode, type AuthErrorCode } from '@/features/auth/authForms'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { clientKey, rateLimit } from '@/utils/rateLimit.server'
import { safeRedirect } from '@/utils/safeRedirect'
import { Button } from '@/components/ui/Button'
import { Alert, Card } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { linkClasses } from '@/components/ui/styles'

const HOUR = 60 * 60 * 1000

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'auth.forgot.title')

/**
 * Sends the "choose a new password" email. Its link goes through /auth/confirm, which signs the
 * person in and continues to /auth/reset.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData()
  const email = String(form.get('email') ?? '').trim()
  const redirectTo = safeRedirect(form.get('redirectTo'), '')
  const fail = (error: AuthErrorCode, status = 400) => data({ error }, { status })

  if (!email) return fail('missing_email')

  // Supabase already limits emails per address. This also stops one visitor from using up
  // the project's hourly email quota, which sign-up confirmations share.
  if (!rateLimit(`reset:visitor:${clientKey(request)}`, 10, HOUR).ok || !rateLimit(`reset:email:${email.toLowerCase()}`, 3, HOUR).ok) {
    return fail('rate_limited', 429)
  }

  const confirmUrl = new URL('/auth/confirm', request.url)
  confirmUrl.searchParams.set('next', redirectTo ? `${RESET_PATH}?${new URLSearchParams({ redirectTo })}` : RESET_PATH)

  const { error } = await context.get(supabaseContext).auth.resetPasswordForEmail(email, { redirectTo: confirmUrl.toString() })
  if (error) {
    const code = toErrorCode(error, 'send_failed')
    // The code only, never the address. "email_address_not_authorized" means Supabase's built-in
    // email service is still in use: it only sends to the project's team (README → Authentication emails).
    if (code === 'send_failed') console.warn(`password reset: email not sent (${error.code ?? error.status ?? 'unknown error'})`)
    return fail(code, code === 'rate_limited' ? 429 : 400)
  }

  // Supabase answers the same way whether or not an account uses this address, and so do we:
  // the form can't be used to find out who has an account.
  return { sent: email }
}

export default function ForgotPasswordPage({ actionData }: Route.ComponentProps) {
  const { t } = useI18n()
  const [searchParams] = useSearchParams()
  const navigation = useNavigation()

  const redirectTo = searchParams.get('redirectTo') ?? ''
  const isSubmitting = navigation.state === 'submitting'
  const sent = actionData && 'sent' in actionData ? actionData.sent : null
  const errorCode: AuthErrorCode | null =
    actionData && 'error' in actionData
      ? actionData.error
      : searchParams.get('error') === 'link_expired'
        ? 'link_expired'
        : null

  return (
    <div className="mx-auto max-w-md">
      <Card className="space-y-5 p-6">
        <div className="space-y-2">
          <h1 className="font-display text-3xl tracking-tight">{t('auth.forgot.title')}</h1>
          <p className="text-sm text-ink-2">{t('auth.forgot.intro')}</p>
        </div>

        {errorCode && <Alert tone="error">{t(`auth.error.${errorCode}` as MessageKey)}</Alert>}
        {sent && (
          <Alert tone="success" title={t('auth.forgot.sentTitle')}>
            <p>{t('auth.forgot.sent', { email: sent })}</p>
            <p className="mt-2">{t('auth.forgot.sentHelp')}</p>
          </Alert>
        )}

        <Form method="post" className="space-y-4">
          <input type="hidden" name="redirectTo" value={redirectTo} />

          <Field label={t('auth.email')} htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
          </Field>

          <Button type="submit" block size="lg" disabled={isSubmitting}>
            {isSubmitting ? t('auth.submitting') : t(sent ? 'auth.forgot.resend' : 'auth.forgot.submit')}
          </Button>
        </Form>

        <p className="text-center text-sm">
          <Link to={redirectTo ? `/auth?${new URLSearchParams({ redirectTo })}` : '/auth'} className={linkClasses}>
            {t('auth.backToSignIn')}
          </Link>
        </p>
      </Card>
    </div>
  )
}
