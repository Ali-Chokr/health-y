/** Shared by the sign-in, sign-up and password reset pages. Message text is in `i18n/messages/auth.ts`. */
export type AuthErrorCode =
  | 'missing'
  | 'missing_email'
  | 'weak_password'
  | 'password_mismatch'
  | 'same_password'
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'user_already_exists'
  | 'rate_limited'
  | 'confirmation_failed'
  | 'link_expired'
  | 'reauthentication_needed'
  | 'send_failed'
  | 'reset_failed'
  | 'generic'

export const MIN_PASSWORD_LENGTH = 8

const SUPABASE_ERROR_CODES: Record<string, AuthErrorCode> = {
  invalid_credentials: 'invalid_credentials',
  email_not_confirmed: 'email_not_confirmed',
  user_already_exists: 'user_already_exists',
  email_exists: 'user_already_exists',
  weak_password: 'weak_password',
  same_password: 'same_password',
  reauthentication_needed: 'reauthentication_needed',
  over_email_send_rate_limit: 'rate_limited',
  over_request_rate_limit: 'rate_limited',
}

/** Turns a Supabase auth error into one of our message codes (shown in the visitor's language). */
export function toErrorCode(error: { code?: string; status?: number }, fallback: AuthErrorCode = 'generic'): AuthErrorCode {
  return (error.code && SUPABASE_ERROR_CODES[error.code]) || (error.status === 429 ? 'rate_limited' : fallback)
}

/** Where the password reset email leads, after /auth/confirm has signed the person in. */
export const RESET_PATH = '/auth/reset'
