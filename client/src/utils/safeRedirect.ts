const BASE = 'http://health-y.invalid'

/**
 * Returns `to` if it is a path on this site, otherwise `fallback`.
 *
 * Use it for every redirect target that comes from the URL or a form (e.g. `?redirectTo=`).
 * It blocks "open redirects", where a crafted link sends someone to another site
 * right after they sign in (`/auth?redirectTo=https://evil.example`, `//evil.example`, ...).
 */
export function safeRedirect(to: FormDataEntryValue | string | null | undefined, fallback = '/'): string {
  if (typeof to !== 'string' || !to.startsWith('/')) return fallback

  try {
    // Let the URL parser normalise tricks like "/\evil.example" or "/\t/evil.example".
    const url = new URL(to, BASE)
    if (url.origin !== BASE) return fallback
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return fallback
  }
}
