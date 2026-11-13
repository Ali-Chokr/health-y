import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useRevalidator } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { getSupabaseBrowserClient } from '@/utils/supabase'
import { AuthContext, type AuthUser } from './AuthContext'

type AuthProviderProps = {
  /** The user the server verified for this request (from the root loader). */
  user: AuthUser | null
  children: ReactNode
}

/**
 * Shares the signed-in user with the app.
 *
 * The server is the source of truth: `user` comes from the root loader, which re-runs after
 * every sign-in and sign-out (they are server actions). This component also notices auth
 * changes that happen only in the browser (session expired, signed out in another tab)
 * and asks the server to check again.
 */
export function AuthProvider({ user, children }: AuthProviderProps) {
  const queryClient = useQueryClient()
  const { revalidate } = useRevalidator()
  const userId = user?.id ?? null
  const lastUserId = useRef(userId)

  // Drop cached data (prescriptions, dose logs, ...) when the user signs out or switches account.
  useEffect(() => {
    if (lastUserId.current !== null && lastUserId.current !== userId) {
      queryClient.clear()
    }
    lastUserId.current = userId
  }, [userId, queryClient])

  useEffect(() => {
    const {
      data: { subscription },
    } = getSupabaseBrowserClient().auth.onAuthStateChange((_event, session) => {
      if ((session?.user.id ?? null) !== lastUserId.current) {
        void revalidate()
      }
    })
    return () => subscription.unsubscribe()
  }, [revalidate])

  const value = useMemo(() => ({ user, isAuthenticated: user !== null }), [user])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
