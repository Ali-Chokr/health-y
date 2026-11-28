// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RouterContextProvider, type UNSAFE_DataWithResponseInit } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseContext } from '@/features/auth/auth.server'
import { resetRateLimits } from '@/utils/rateLimit.server'
import { action } from './ForgotPasswordPage'

const auth = { resetPasswordForEmail: vi.fn() }

async function submit(fields: Record<string, string>, ip = '203.0.113.7') {
  const url = new URL('http://localhost/auth/forgot')
  const context = new RouterContextProvider()
  context.set(supabaseContext, { auth } as unknown as SupabaseClient)
  const request = new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': ip },
    body: new URLSearchParams(fields).toString(),
  })
  return action({ request, url, pattern: '/auth/forgot', params: {}, context })
}

const errorOf = (result: unknown) => (result as UNSAFE_DataWithResponseInit<{ error: string }>).data.error
const statusOf = (result: unknown) => (result as UNSAFE_DataWithResponseInit<unknown>).init?.status

describe('ForgotPasswordPage action', () => {
  beforeEach(() => {
    auth.resetPasswordForEmail.mockReset()
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null })
    resetRateLimits()
  })

  it('sends a link that signs the person in and continues to /auth/reset', async () => {
    const result = await submit({ email: ' pat@example.com ' })

    expect(result).toEqual({ sent: 'pat@example.com' })
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('pat@example.com', {
      redirectTo: 'http://localhost/auth/confirm?next=%2Fauth%2Freset',
    })
  })

  it('keeps where the person was going, but only within the site', async () => {
    await submit({ email: 'pat@example.com', redirectTo: '/providers/abc/book/xyz' })
    const link = new URL(auth.resetPasswordForEmail.mock.calls[0]![1].redirectTo)
    expect(link.searchParams.get('next')).toBe('/auth/reset?redirectTo=%2Fproviders%2Fabc%2Fbook%2Fxyz')

    await submit({ email: 'pat@example.com', redirectTo: 'https://evil.example' })
    expect(new URL(auth.resetPasswordForEmail.mock.calls[1]![1].redirectTo).searchParams.get('next')).toBe('/auth/reset')
  })

  it('asks for the email before calling Supabase', async () => {
    const result = await submit({ email: '  ' })

    expect(errorOf(result)).toBe('missing_email')
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled()
  })

  it('passes on Supabase rate limits', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: null, error: { code: 'over_email_send_rate_limit', status: 429 } })
    const result = await submit({ email: 'pat@example.com' })

    expect(errorOf(result)).toBe('rate_limited')
    expect(statusOf(result)).toBe(429)
  })

  it('says the email could not be sent, and logs only the error code', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    auth.resetPasswordForEmail.mockResolvedValue({ data: null, error: { code: 'email_address_not_authorized', status: 400 } })
    const result = await submit({ email: 'pat@example.com' })

    expect(errorOf(result)).toBe('send_failed')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('email_address_not_authorized'))
    expect(String(warn.mock.calls[0]![0])).not.toContain('pat@example.com')
    warn.mockRestore()
  })

  it('limits requests for one address, and from one visitor', async () => {
    for (let i = 0; i < 3; i += 1) expect(await submit({ email: 'pat@example.com' }, `198.51.100.${i}`)).toEqual({ sent: 'pat@example.com' })
    expect(errorOf(await submit({ email: 'PAT@example.com' }, '198.51.100.9'))).toBe('rate_limited')

    for (let i = 0; i < 10; i += 1) await submit({ email: `person${i}@example.com` })
    expect(errorOf(await submit({ email: 'someone-else@example.com' }))).toBe('rate_limited')
    expect(auth.resetPasswordForEmail).toHaveBeenCalledTimes(13)
  })
})
