/**
 * Server-side settings, read at runtime (so one build works in every environment).
 * In development, `react-router dev` loads client/.env.local into process.env.
 * The older VITE_* names still work so existing .env.local files keep working.
 */
function firstSet(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim()
    if (value) return value
  }
  return undefined
}

function required(...names: string[]): string {
  const value = firstSet(...names)
  if (!value) throw new Error(`Missing required environment variable: ${names[0]}`)
  return value
}

export function getSupabaseConfig() {
  return {
    url: required('SUPABASE_URL', 'VITE_SUPABASE_URL'),
    anonKey: required('SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY'),
  }
}

/** Needed only for account deletion. Never expose it to the browser. */
export function getServiceRoleKey(): string | undefined {
  return firstSet('SUPABASE_SERVICE_ROLE_KEY')
}

/** The search assistant uses Claude when a key is set, and keyword matching otherwise. */
export function getAssistantConfig() {
  return {
    apiKey: firstSet('ANTHROPIC_API_KEY'),
    model: firstSet('ASSISTANT_MODEL') ?? 'claude-opus-5-5',
  }
}

/** True when the app runs as the local demo (`npm run demo` sets HEALTH_Y_DEMO=1). */
export function isDemo(): boolean {
  return process.env.HEALTH_Y_DEMO === '1'
}
