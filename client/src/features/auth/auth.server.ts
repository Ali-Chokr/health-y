import { createContext, data, redirect, type MiddlewareFunction, type RouterContextProvider } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseServerClient } from '@/utils/supabase.server'
import type { AuthUser } from './AuthContext'

/** Supabase client for the current request, acting as the user who sent it (or anonymous). */
export const supabaseContext = createContext<SupabaseClient>()

/** The signed-in user for the current request, verified on the server. `null` for visitors. */
export const userContext = createContext<AuthUser | null>(null)

/**
 * Runs on the server for every page and data request (registered in root.tsx).
 *
 * It verifies the session from the request's cookies once, shares the result with all
 * loaders and actions through `context`, and adds any refreshed session cookies to the response.
 */
export const authMiddleware: MiddlewareFunction<Response> = async ({ request, context }, next) => {
  const responseHeaders = new Headers()
  const supabase = createSupabaseServerClient(request, responseHeaders)

  // getClaims() verifies the access token (refreshing it first if it has expired), so the
  // result can be trusted for access decisions. getSession() alone would not be verified.
  // It must run before anything renders, so a refreshed session lands on this response.
  const { data } = await supabase.auth.getClaims()
  const claims = data?.claims

  context.set(supabaseContext, supabase)
  context.set(userContext, claims ? { id: claims.sub, email: claims.email ?? null } : null)

  const response = await next()

  for (const cookie of responseHeaders.getSetCookie()) {
    response.headers.append('Set-Cookie', cookie)
  }
  responseHeaders.forEach((value, key) => {
    if (key !== 'set-cookie') response.headers.set(key, value)
  })

  return response
}

/**
 * Returns the signed-in user, or redirects to the sign-in page (and back here afterwards).
 *
 * Call it at the top of every loader or action that needs an account. Row Level Security in
 * the database stays the real security boundary; this keeps visitors out of account pages.
 */
export function requireUser({ url, context }: { url: URL; context: Readonly<RouterContextProvider> }): AuthUser {
  const user = context.get(userContext)
  if (!user) {
    const params = new URLSearchParams({ redirectTo: `${url.pathname}${url.search}` })
    throw redirect(`/auth?${params}`)
  }
  return user
}

/**
 * Like requireUser, but for the admin area. Non-admins get a plain 404 so the area's
 * existence isn't advertised. Database functions re-check the role themselves.
 */
export async function requireAdmin(args: { url: URL; context: Readonly<RouterContextProvider> }): Promise<AuthUser> {
  const user = requireUser(args)
  const { data: role } = await args.context
    .get(supabaseContext)
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('role', 'admin')
    .maybeSingle()
  if (!role) throw data(null, { status: 404 })
  return user
}
