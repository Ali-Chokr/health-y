import { Form, Link, data, redirect, useNavigation, useSearchParams } from 'react-router'
import type { Route } from './+types/AuthPage'
import { supabaseContext, userContext } from '@/features/auth/auth.server'
import { safeRedirect } from '@/utils/safeRedirect'
import styles from './AuthPage.module.css'
import primitives from '@/styles/primitives.module.css'
import layout from '@/components/Layout.module.css'
import typography from '@/styles/typography.module.css'
import { Button, FormRow } from '@/components/primitives'

type Mode = 'signin' | 'signup'

export const meta: Route.MetaFunction = () => [{ title: 'Sign in · Health-y' }]

export function loader({ url, context }: Route.LoaderArgs) {
  // Already signed in: skip the form.
  if (context.get(userContext)) {
    throw redirect(safeRedirect(url.searchParams.get('redirectTo'), '/dashboard'))
  }
  return null
}

/** Runs on the server when the form is submitted. Supabase sets the session cookies. */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData()
  const mode: Mode = form.get('mode') === 'signup' ? 'signup' : 'signin'
  const email = String(form.get('email') ?? '').trim()
  const password = String(form.get('password') ?? '')
  const redirectTo = safeRedirect(form.get('redirectTo'), '/dashboard')

  if (!email || !password) {
    return data({ error: 'Enter your email and password.' }, { status: 400 })
  }

  const supabase = context.get(supabaseContext)

  if (mode === 'signup') {
    const confirmUrl = new URL('/auth/confirm', request.url)
    confirmUrl.searchParams.set('next', redirectTo)

    const { data: signUp, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: confirmUrl.toString() },
    })
    if (error) return data({ error: error.message }, { status: 400 })

    // Email confirmation is turned off in Supabase: the account is ready to use.
    if (signUp.session) throw redirect(redirectTo)

    return { notice: 'Sign up successful! Check your email to confirm your account.' }
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return data({ error: error.message }, { status: 400 })

  throw redirect(redirectTo)
}

export default function AuthPage({ actionData }: Route.ComponentProps) {
  const [searchParams] = useSearchParams()
  const navigation = useNavigation()

  const mode: Mode = searchParams.get('mode') === 'signup' ? 'signup' : 'signin'
  const redirectTo = searchParams.get('redirectTo') ?? ''
  const isSubmitting = navigation.formData !== undefined

  const error =
    actionData && 'error' in actionData
      ? actionData.error
      : searchParams.get('error') === 'confirmation_failed'
        ? 'That confirmation link is invalid or has expired. Sign in, or sign up again to get a new link.'
        : null
  const notice = actionData && 'notice' in actionData ? actionData.notice : null

  // Switching between sign-in and sign-up keeps ?redirectTo.
  const switchParams = new URLSearchParams(searchParams)
  switchParams.delete('error')
  if (mode === 'signin') switchParams.set('mode', 'signup')
  else switchParams.delete('mode')

  return (
    <div className={layout.pageCenter}>
      <section className={styles.authPanel}>
        <h1 className={typography.h1}>{mode === 'signin' ? 'Sign in' : 'Create account'}</h1>
        {error && (
          <div role="alert" className={`${primitives.alert} ${primitives.alertError}`}>
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className={`${primitives.alert} ${primitives.alertSuccess}`}>
            {notice}
          </div>
        )}

        <Form method="post" className={styles.authForm}>
          <input type="hidden" name="mode" value={mode} />
          <input type="hidden" name="redirectTo" value={redirectTo} />

          <FormRow label="Email" htmlFor="email">
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              required
            />
          </FormRow>

          <FormRow label="Password" htmlFor="password">
            <input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              placeholder="••••••••"
              required
            />
          </FormRow>

          <Button type="submit" variant="primary" disabled={isSubmitting}>
            {isSubmitting ? 'Loading...' : mode === 'signin' ? 'Sign in' : 'Sign up'}
          </Button>
        </Form>

        <Link
          to={`?${switchParams}`}
          className="inline-flex items-center rounded font-medium transition-colors px-6 py-3 text-base bg-[var(--surface-2)] text-[var(--ink-1)] hover:bg-[#ddd5cc]"
        >
          {mode === 'signin' ? 'Need an account?' : 'Have an account?'}
        </Link>
      </section>
    </div>
  )
}
