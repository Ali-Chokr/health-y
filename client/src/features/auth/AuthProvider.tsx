import { useMemo, type ReactNode } from 'react'
import { AuthContext, type AuthUser } from './AuthContext'

type AuthProviderProps = {
  /** The user the server verified for this request (from the root loader). */
  user: AuthUser | null
  children: ReactNode
}

/**
 * Shares the signed-in user with the app. The server is the only source of truth:
 * the root loader re-runs after every sign-in and sign-out (they are server actions),
 * and the browser never handles Supabase tokens itself.
 */
export function AuthProvider({ user, children }: AuthProviderProps) {
  const value = useMemo(() => ({ user, isAuthenticated: user !== null }), [user])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
