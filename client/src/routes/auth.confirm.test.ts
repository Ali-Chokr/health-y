// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RouterContextProvider } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseContext } from '@/features/auth/auth.server'
import { loader } from './auth.confirm'

const auth = { exchangeCodeForSession: vi.fn(), verifyOtp: vi.fn() }

async function open(search: string) {
  const url = new URL(`http://localhost/auth/confirm${search}`)
  const context = new RouterContextProvider()
  context.set(supabaseContext, { auth } as unknown as SupabaseClient)
  try {
    await loader({ request: new Request(url), url, pattern: '/auth/confirm', params: {}, context })
  } catch (thrown) {
    return (thrown as Response).headers.get('Location')
  }
  throw new Error('expected a redirect')
}

describe('/auth/confirm', () => {
  beforeEach(() => {
    auth.exchangeCodeForSession.mockReset().mockResolvedValue({ data: {}, error: null })
    auth.verifyOtp.mockReset().mockResolvedValue({ data: {}, error: null })
  })

  it('signs the person in and continues to the page in the link', async () => {
    expect(await open('?code=abc&next=%2Fauth%2Freset')).toBe('/auth/reset')
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('abc')

    expect(await open('?token_hash=xyz&type=recovery&next=%2Fauth%2Freset')).toBe('/auth/reset')
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'xyz', type: 'recovery' })
  })

  it('never continues to another site', async () => {
    expect(await open('?code=abc&next=https%3A%2F%2Fevil.example')).toBe('/me')
  })

  it('offers a new reset link when a reset link fails, keeping where the person was going', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ data: {}, error: { code: 'flow_state_expired' } })

    expect(await open('?code=abc&next=%2Fauth%2Freset')).toBe('/auth/forgot?error=link_expired')
    expect(await open(`?code=abc&next=${encodeURIComponent('/auth/reset?redirectTo=%2Fme%2Forders')}`)).toBe(
      '/auth/forgot?redirectTo=%2Fme%2Forders&error=link_expired',
    )
    // Supabase's own error redirect, without a code.
    expect(await open('?error=access_denied&error_code=otp_expired&next=%2Fauth%2Freset')).toBe('/auth/forgot?error=link_expired')
  })

  it('reports other failed links on the sign-in page', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ data: {}, error: { code: 'flow_state_expired' } })
    expect(await open('?code=abc&next=%2Fme')).toBe('/auth?error=confirmation_failed')
    expect(await open('?code=abc&next=%2Fauth%2Fresetting')).toBe('/auth?error=confirmation_failed')
  })
})
