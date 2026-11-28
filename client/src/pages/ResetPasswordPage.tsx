import { Form, Link, data, redirect, useNavigation, useSearchParams } from 'react-router'
import { isAuthSessionMissingError } from '@supabase/supabase-js'
import type { Route } from './+types/ResetPasswordPage'
import { supabaseContext, userContext } from '@/features/auth/auth.server'
import { MIN_PASSWORD_LENGTH, toErrorCode, type AuthErrorCode } from '@/features/auth/authForms'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { safeRedirect } from '@/utils/safeRedirect'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Alert, Card } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { linkClasses } from '@/components/ui/styles'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'auth.reset.title')

/** Back to "Forgot your password?", keeping ?redirectTo. */
function linkExpired(url: URL) {
  const params = new URLSearchParams({ error: 'link_expired' })
  const redirectTo = url.searchParams.get('redirectTo')
  if (redirectTo) params.set('redirectTo', redirectTo)
  return redirect(`/auth/forgot?${params}`)
}

/**
 * People arrive here from the reset email, through /auth/confirm, which has signed them in.
 * Without a session, the link didn't work (expired, already used, or opened in another browser).
 */
export function loader({ url, context }: Route.LoaderArgs) {
  const user = context.get(userContext)
  if (!user) throw linkExpired(url)
  return { email: user.email }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  if (!context.get(userContext)) throw linkExpired(url)

  const form = await request.formData()
  const password = String(form.get('password') ?? '')
  const confirm = String(form.get('confirm') ?? '')
  const fail = (error: AuthErrorCode) => data({ error }, { status: 400 })

  if (password.length < MIN_PASSWORD_LENGTH) return fail('weak_password')
  if (password !== confirm) return fail('password_mismatch')

  const supabase = context.get(supabaseContext)
  const { error } = await supabase.auth.updateUser({ password })
  if (error) {
    if (isAuthSessionMissingError(error)) throw linkExpired(url)
    return fail(toErrorCode(error, 'reset_failed'))
  }

  // Whoever knew the old password may still be signed in somewhere: end every other session.
  const { error: signOutError } = await supabase.auth.signOut({ scope: 'others' })
  if (signOutError) console.warn(`password reset: other sessions not signed out (${signOutError.code ?? signOutError.status ?? 'unknown error'})`)

  return { done: true as const, othersSignedOut: !signOutError }
}

export default function ResetPasswordPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useI18n()
  const [searchParams] = useSearchParams()
  const navigation = useNavigation()

  const isSubmitting = navigation.state === 'submitting'
  const errorCode = actionData && 'error' in actionData ? actionData.error : null
  const continueTo = safeRedirect(searchParams.get('redirectTo'), '/me')

  if (actionData && 'done' in actionData) {
    return (
      <div className="mx-auto max-w-md">
        <Card className="space-y-5 p-6">
          <h1 className="font-display text-3xl tracking-tight">{t('auth.reset.doneTitle')}</h1>
          <Alert tone="success">
            {t('auth.reset.done')}
            {actionData.othersSignedOut && ` ${t('auth.reset.othersSignedOut')}`}
          </Alert>
          <ButtonLink to={continueTo} block size="lg">
            {t('auth.reset.continue')}
          </ButtonLink>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-md">
      <Card className="space-y-5 p-6">
        <div className="space-y-2">
          <h1 className="font-display text-3xl tracking-tight">{t('auth.reset.title')}</h1>
          {loaderData.email && <p className="text-sm text-ink-2">{t('auth.reset.for', { email: loaderData.email })}</p>}
        </div>

        {errorCode && (
          <Alert tone="error">
            {t(`auth.error.${errorCode}` as MessageKey)}
            {errorCode === 'reauthentication_needed' && (
              <>
                {' '}
                <Link to="/auth/forgot" className={linkClasses}>
                  {t('auth.reset.newLink')}
                </Link>
              </>
            )}
          </Alert>
        )}

        <Form method="post" className="space-y-4">
          <Field label={t('auth.reset.password')} htmlFor="password" hint={t('auth.passwordHint')}>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              aria-describedby="password-hint"
              required
            />
          </Field>

          <Field label={t('auth.reset.confirm')} htmlFor="confirm">
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
          </Field>

          <Button type="submit" block size="lg" disabled={isSubmitting}>
            {isSubmitting ? t('auth.submitting') : t('auth.reset.submit')}
          </Button>
        </Form>
      </Card>
    </div>
  )
}
