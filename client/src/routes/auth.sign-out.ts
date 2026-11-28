import { redirect } from 'react-router'
import type { Route } from './+types/auth.sign-out'
import { supabaseContext } from '@/features/auth/auth.server'

/** POST /auth/sign-out: ends the session on Supabase and clears the auth cookies. */
export async function action({ context }: Route.ActionArgs) {
  await context.get(supabaseContext).auth.signOut()
  throw redirect('/')
}

/** Opening the URL directly just goes home: signing out needs a form POST. */
export function loader() {
  throw redirect('/')
}
