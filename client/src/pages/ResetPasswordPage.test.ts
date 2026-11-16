// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RouterContextProvider, type UNSAFE_DataWithResponseInit } from 'react-router'
import { AuthSessionMissingError, type SupabaseClient } from '@supabase/supabase-js'
import { supabaseContext, userContext } from '@/features/auth/auth.server'
import { action, loader } from './ResetPasswordPage'

const auth = { updateUser: vi.fn(), signOut: vi.fn() }
const PAT = { id: '11111111-1111-4111-8111-111111111111', email: 'pat@example.com' }

function contextFor(user: typeof PAT | null) {
  const context = new RouterContextProvider()
  context.set(supabaseContext, { auth } as unknown as SupabaseClient)
  context.set(userContext, user)
  return context
}

async function run<T>(fn: () => T | Promise<T>) {
  try {
    return { result: await fn() }
  } catch (thrown) {
    return { thrown }
  }
}

function submit(fields: Record<string, string>, user: typeof PAT | null = PAT, search = '') {
  const url = new URL(`http://localhost/auth/reset${search}`)
  const request = new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  })
  return run(() => action({ request, url, pattern: '/auth/reset', params: {}, context: contextFor(user) }))
}

function load(user: typeof PAT | null, search = '') {
  const url = new URL(`http://localhost/auth/reset${search}`)
  return run(() => loader({ request: new Request(url), url, pattern: '/auth/reset', params: {}, context: contextFor(user) }))
}

const location = (thrown: unknown) => (thrown as Response).headers.get('Location')
const errorOf = (result: unknown) => (result as UNSAFE_DataWithResponseInit<{ error: string }>).data.error

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    auth.updateUser.mockReset().mockResolvedValue({ data: { user: PAT }, error: null })
    auth.signOut.mockReset().mockResolvedValue({ error: null })
  })

  it('shows the form to the person the reset link signed in', async () => {
    expect((await load(PAT)).result).toEqual({ email: 'pat@example.com' })
  })

  it('sends visitors without a working link back to ask for a new one', async () => {
    expect(location((await load(null)).thrown)).toBe('/auth/forgot?error=link_expired')
    expect(location((await load(null, '?redirectTo=%2Fme%2Forders')).thrown)).toBe('/auth/forgot?error=link_expired&redirectTo=%2Fme%2Forders')
    expect(location((await submit({ password: 'new-password', confirm: 'new-password' }, null)).thrown)).toBe(
      '/auth/forgot?error=link_expired',
    )
    expect(auth.updateUser).not.toHaveBeenCalled()
  })

  it('saves the new password and signs out the other devices', async () => {
    const { result } = await submit({ password: 'new-password', confirm: 'new-password' })

    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'new-password' })
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'others' })
    expect(result).toEqual({ done: true, othersSignedOut: true })
  })

  it('still reports the change when signing out the other devices fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    auth.signOut.mockResolvedValue({ error: { status: 500 } })

    expect((await submit({ password: 'new-password', confirm: 'new-password' })).result).toEqual({ done: true, othersSignedOut: false })
    warn.mockRestore()
  })

  it('checks the two passwords before calling Supabase', async () => {
    expect(errorOf((await submit({ password: 'short', confirm: 'short' })).result)).toBe('weak_password')
    expect(errorOf((await submit({ password: 'new-password', confirm: 'new-passw0rd' })).result)).toBe('password_mismatch')
    expect(auth.updateUser).not.toHaveBeenCalled()
  })

  it('explains the refusals Supabase can give', async () => {
    auth.updateUser.mockResolvedValueOnce({ data: { user: null }, error: { code: 'same_password', status: 422 } })
    expect(errorOf((await submit({ password: 'old-password', confirm: 'old-password' })).result)).toBe('same_password')

    auth.updateUser.mockResolvedValueOnce({ data: { user: null }, error: { code: 'reauthentication_needed', status: 400 } })
    expect(errorOf((await submit({ password: 'new-password', confirm: 'new-password' })).result)).toBe('reauthentication_needed')

    auth.updateUser.mockResolvedValueOnce({ data: { user: null }, error: { code: 'unexpected_failure', status: 500 } })
    expect(errorOf((await submit({ password: 'new-password', confirm: 'new-password' })).result)).toBe('reset_failed')

    auth.updateUser.mockResolvedValueOnce({ data: { user: null }, error: new AuthSessionMissingError() })
    expect(location((await submit({ password: 'new-password', confirm: 'new-password' })).thrown)).toBe('/auth/forgot?error=link_expired')

    expect(auth.signOut).not.toHaveBeenCalled()
  })
})
