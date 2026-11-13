import { Form, Link, data, redirect, useNavigation, useSearchParams } from 'react-router'
import type { Route } from './+types/AuthPage'
import { supabaseContext, userContext } from '@/features/auth/auth.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { safeRedirect } from '@/utils/safeRedirect'
import { Button } from '@/components/ui/Button'
import { Alert, Card } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { linkClasses } from '@/components/ui/styles'

type Mode = 'signin' | 'signup'

export type AuthErrorCode =
  | 'missing'
  | 'weak_password'
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'user_already_exists'
  | 'rate_limited'
  | 'confirmation_failed'
  | 'generic'

const SUPABASE_ERROR_CODES: Record<string, AuthErrorCode> = {
  invalid_credentials: 'invalid_credentials',
  email_not_confirmed: 'email_not_confirmed',
  user_already_exists: 'user_already_exists',
  email_exists: 'user_already_exists',
  weak_password: 'weak_password',
  over_email_send_rate_limit: 'rate_limited',
  over_request_rate_limit: 'rate_limited',
}

/** Turns a Supabase auth error into one of our message codes (shown in the visitor's language). */
function toErrorCode(error: { code?: string; status?: number }): AuthErrorCode {
  return (error.code && SUPABASE_ERROR_CODES[error.code]) || (error.status === 429 ? 'rate_limited' : 'generic')
}

const MIN_PASSWORD_LENGTH = 8
const DEFAULT_REDIRECT = '/me'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'auth.signIn.title')

export function loader({ url, context }: Route.LoaderArgs) {
  // Already signed in: skip the form.
  if (context.get(userContext)) {
    throw redirect(safeRedirect(url.searchParams.get('redirectTo'), DEFAULT_REDIRECT))
  }
  return null
}

/** Runs on the server when the form is submitted. Supabase sets the session cookies. */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData()
  const mode: Mode = form.get('mode') === 'signup' ? 'signup' : 'signin'
  const email = String(form.get('email') ?? '').trim()
  const password = String(form.get('password') ?? '')
  const redirectTo = safeRedirect(form.get('redirectTo'), DEFAULT_REDIRECT)
  const fail = (error: AuthErrorCode) => data({ error }, { status: 400 })

  if (!email || !password) return fail('missing')

  const supabase = context.get(supabaseContext)

  if (mode === 'signup') {
    if (password.length < MIN_PASSWORD_LENGTH) return fail('weak_password')

    const confirmUrl = new URL('/auth/confirm', request.url)
    confirmUrl.searchParams.set('next', redirectTo)

    const { data: signUp, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: confirmUrl.toString() },
    })
    if (error) return fail(toErrorCode(error))

    // Email confirmation is turned off in Supabase: the account is ready to use.
    if (signUp.session) throw redirect(redirectTo)

    return { notice: 'checkEmail' as const }
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return fail(toErrorCode(error))

  throw redirect(redirectTo)
}

export default function AuthPage({ actionData }: Route.ComponentProps) {
  const { t } = useI18n()
  const [searchParams] = useSearchParams()
  const navigation = useNavigation()

  const mode: Mode = searchParams.get('mode') === 'signup' ? 'signup' : 'signin'
  const redirectTo = searchParams.get('redirectTo') ?? ''
  const isSubmitting = navigation.formData !== undefined && navigation.formAction?.startsWith('/auth') === true

  const errorCode: AuthErrorCode | null =
    actionData && 'error' in actionData
      ? actionData.error
      : searchParams.get('error') === 'confirmation_failed'
        ? 'confirmation_failed'
        : null
  const checkEmail = actionData && 'notice' in actionData

  // Switching between sign-in and sign-up keeps ?redirectTo.
  const switchParams = new URLSearchParams(searchParams)
  switchParams.delete('error')
  if (mode === 'signin') switchParams.set('mode', 'signup')
  else switchParams.delete('mode')

  return (
    <div className="mx-auto max-w-md">
      <Card className="space-y-5 p-6">
        <div className="space-y-2">
          <h1 className="font-display text-3xl tracking-tight">{t(mode === 'signin' ? 'auth.signIn.title' : 'auth.signUp.title')}</h1>
          <p className="text-sm text-ink-2">{t('auth.why')}</p>
        </div>

        {errorCode && <Alert tone="error">{t(`auth.error.${errorCode}` as MessageKey)}</Alert>}
        {checkEmail && <Alert tone="success">{t('auth.signUp.checkEmail')}</Alert>}

        <Form method="post" className="space-y-4">
          <input type="hidden" name="mode" value={mode} />
          <input type="hidden" name="redirectTo" value={redirectTo} />

          <Field label={t('auth.email')} htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
          </Field>

          <Field label={t('auth.password')} htmlFor="password" hint={mode === 'signup' ? t('auth.passwordHint') : undefined}>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              minLength={mode === 'signup' ? MIN_PASSWORD_LENGTH : undefined}
              aria-describedby={mode === 'signup' ? 'password-hint' : undefined}
              required
            />
          </Field>

          <Button type="submit" block size="lg" disabled={isSubmitting}>
            {isSubmitting ? t('auth.submitting') : t(mode === 'signin' ? 'auth.signIn.submit' : 'auth.signUp.submit')}
          </Button>
        </Form>

        <p className="text-center text-sm">
          <Link to={`?${switchParams}`} className={linkClasses}>
            {t(mode === 'signin' ? 'auth.toSignUp' : 'auth.toSignIn')}
          </Link>
        </p>
      </Card>
    </div>
  )
}
