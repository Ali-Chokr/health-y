// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RouterContextProvider } from 'react-router'

const { getClaims } = vi.hoisted(() => ({ getClaims: vi.fn() }))

// Fake server client: like the real one, it writes refreshed cookies and no-cache headers
// into the headers object it was given.
vi.mock('@/utils/supabase.server', () => ({
  createSupabaseServerClient: (_request: Request, responseHeaders: Headers) => ({
    auth: {
      getClaims: async () => {
        responseHeaders.append('Set-Cookie', 'sb-test-auth-token=refreshed; Path=/')
        responseHeaders.set('Cache-Control', 'private, no-cache, no-store, must-revalidate, max-age=0')
        return getClaims()
      },
    },
  }),
}))

import { authMiddleware, requireUser, supabaseContext, userContext } from './auth.server'

function runMiddleware(path = '/dashboard') {
  const url = new URL(path, 'http://localhost')
  const context = new RouterContextProvider()
  const next = vi.fn(async () => new Response('page', { headers: { 'Set-Cookie': 'theme=light; Path=/' } }))
  const result = authMiddleware({ request: new Request(url), url, pattern: url.pathname, params: {}, context }, next)
  return { context, next, result }
}

function catchThrown(fn: () => unknown): unknown {
  try {
    fn()
  } catch (thrown) {
    return thrown
  }
  throw new Error('Expected the function to throw')
}

describe('authMiddleware', () => {
  beforeEach(() => getClaims.mockReset())

  it('shares the verified user and the request client with loaders and actions', async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: 'user-1', email: 'pat@example.com' } }, error: null })
    const { context, next, result } = runMiddleware()
    await result

    expect(next).toHaveBeenCalledOnce()
    expect(context.get(userContext)).toEqual({ id: 'user-1', email: 'pat@example.com' })
    expect(context.get(supabaseContext)).toBeDefined()
  })

  it('treats a missing or invalid session as a visitor', async () => {
    getClaims.mockResolvedValue({ data: null, error: null })
    const { context, result } = runMiddleware()
    await result

    expect(context.get(userContext)).toBeNull()
  })

  it('adds refreshed auth cookies and no-cache headers to the response, keeping existing cookies', async () => {
    getClaims.mockResolvedValue({ data: null, error: null })
    const response = (await runMiddleware().result) as Response

    expect(response.headers.getSetCookie()).toEqual([
      'theme=light; Path=/',
      'sb-test-auth-token=refreshed; Path=/',
    ])
    expect(response.headers.get('Cache-Control')).toContain('no-store')
  })
})

describe('requireUser', () => {
  it('returns the signed-in user', () => {
    const context = new RouterContextProvider()
    context.set(userContext, { id: 'user-1', email: null })

    expect(requireUser({ url: new URL('http://localhost/dashboard'), context })).toEqual({ id: 'user-1', email: null })
  })

  it('sends visitors to sign in, then back to the page they wanted', () => {
    const thrown = catchThrown(() =>
      requireUser({ url: new URL('http://localhost/dashboard?tab=today'), context: new RouterContextProvider() }),
    )

    expect(thrown).toBeInstanceOf(Response)
    const response = thrown as Response
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe('/auth?redirectTo=%2Fdashboard%3Ftab%3Dtoday')
  })
})
