import { createContext } from 'react'

/** The signed-in user, as verified on the server. */
export type AuthUser = {
  id: string
  email: string | null
}

export type AuthContextType = {
  user: AuthUser | null
  isAuthenticated: boolean
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined)
