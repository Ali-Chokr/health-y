import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr'
import { getSupabaseConfig } from '@/utils/env.server'

/** True when the visitor reached us over HTTPS (directly or through a proxy). */
function isHttps(request: Request): boolean {
  return new URL(request.url).protocol === 'https:' || request.headers.get('X-Forwarded-Proto') === 'https'
}

/**
 * Supabase client for server code (middleware, loaders, actions). The browser never
 * talks to Supabase: every read and write goes through our server.
 *
 * It reads the session from the request's cookies and writes refreshed or cleared
 * session cookies (plus no-cache headers, so a CDN never serves one user's cookies
 * to another) into `responseHeaders`. The cookies are httpOnly, so page scripts
 * can't read the tokens.
 *
 * Create one per request and never share it: it acts as whoever sent the request.
 * Route code gets it from `context.get(supabaseContext)` (see features/auth/auth.server.ts).
 */
export function createSupabaseServerClient(request: Request, responseHeaders: Headers) {
  const { url, anonKey } = getSupabaseConfig()

  return createServerClient(url, anonKey, {
    cookieOptions: { httpOnly: true, secure: isHttps(request), sameSite: 'lax', path: '/' },
    cookies: {
      getAll() {
        return parseCookieHeader(request.headers.get('Cookie') ?? '').map(({ name, value }) => ({
          name,
          value: value ?? '',
        }))
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value, options } of cookiesToSet) {
          responseHeaders.append('Set-Cookie', serializeCookieHeader(name, value, options))
        }
        for (const [key, value] of Object.entries(headers ?? {})) {
          responseHeaders.set(key, value)
        }
      },
    },
  })
}
