// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RouterContextProvider, type UNSAFE_DataWithResponseInit } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseContext } from '@/features/auth/auth.server'
import { action } from './AuthPage'

const auth = {
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
}

async function submit(fields: Record<string, string>) {
  const url = new URL('http://localhost/auth')
  const context = new RouterContextProvider()
  context.set(supabaseContext, { auth } as unknown as SupabaseClient)
  const request = new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  })

  try {
    return { result: await action({ request, url, pattern: '/auth', params: {}, context }) }
  } catch (thrown) {
    return { thrown }
  }
}

function redirectLocation(thrown: unknown) {
  expect(thrown).toBeInstanceOf(Response)
  return (thrown as Response).headers.get('Location')
}

describe('AuthPage action', () => {
  beforeEach(() => {
    auth.signInWithPassword.mockReset()
    auth.signUp.mockReset()
  })

  it('signs in and redirects to the requested page', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: null })
    const { thrown } = await submit({ mode: 'signin', email: ' pat@example.com ', password: 'pw', redirectTo: '/dashboard?tab=today' })

    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'pat@example.com', password: 'pw' })
    expect(redirectLocation(thrown)).toBe('/dashboard?tab=today')
  })

  it('never redirects to another site after sign-in', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: null })
    const { thrown } = await submit({ mode: 'signin', email: 'pat@example.com', password: 'pw', redirectTo: 'https://evil.example' })

    expect(redirectLocation(thrown)).toBe('/dashboard')
  })

  it('returns the Supabase error when sign-in fails', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { message: 'Invalid login credentials' } })
    const { result } = await submit({ mode: 'signin', email: 'pat@example.com', password: 'wrong' })

    const response = result as UNSAFE_DataWithResponseInit<{ error: string }>
    expect(response.init?.status).toBe(400)
    expect(response.data).toEqual({ error: 'Invalid login credentials' })
  })

  it('rejects an empty form without calling Supabase', async () => {
    const { result } = await submit({ mode: 'signin', email: '', password: '' })

    expect((result as UNSAFE_DataWithResponseInit<{ error: string }>).init?.status).toBe(400)
    expect(auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('signs up and asks the user to confirm their email, linking back to /auth/confirm', async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null })
    const { result } = await submit({ mode: 'signup', email: 'new@example.com', password: 'pw', redirectTo: '/dashboard' })

    expect(result).toEqual({ notice: expect.stringContaining('Check your email') })
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'new@example.com',
      password: 'pw',
      options: { emailRedirectTo: 'http://localhost/auth/confirm?next=%2Fdashboard' },
    })
  })

  it('goes straight in when Supabase does not require email confirmation', async () => {
    auth.signUp.mockResolvedValue({ data: { session: { access_token: 'token' } }, error: null })
    const { thrown } = await submit({ mode: 'signup', email: 'new@example.com', password: 'pw' })

    expect(redirectLocation(thrown)).toBe('/dashboard')
  })
})
