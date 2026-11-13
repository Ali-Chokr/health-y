import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr'
import { env } from '@/utils/env'

/**
 * Supabase client for server code (middleware, loaders, actions).
 *
 * It reads the session from the request's cookies and writes refreshed or cleared
 * session cookies (plus no-cache headers, so a CDN never serves one user's cookies
 * to another) into `responseHeaders`.
 *
 * Create one per request and never share it: it acts as whoever sent the request.
 * Route code gets it from `context.get(supabaseContext)` (see features/auth/auth.server.ts).
 */
export function createSupabaseServerClient(request: Request, responseHeaders: Headers) {
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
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
