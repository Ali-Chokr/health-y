import type { SupabaseClient } from '@supabase/supabase-js'
import { createBrowserClient } from '@supabase/ssr'
import { env } from '@/utils/env'

let browserClient: SupabaseClient | undefined

/**
 * Supabase client for code that runs in the browser (React Query hooks, event handlers).
 *
 * The session is stored in cookies, so the server sees the same signed-in user.
 * Server code (loaders, actions, middleware) must use `context.get(supabaseContext)`
 * instead, which is scoped to the current request.
 */
export function getSupabaseBrowserClient(): SupabaseClient {
  if (typeof document === 'undefined') {
    throw new Error(
      'getSupabaseBrowserClient() was called on the server. In loaders and actions, use context.get(supabaseContext).',
    )
  }
  browserClient ??= createBrowserClient(env.supabaseUrl, env.supabaseAnonKey)
  return browserClient
}
