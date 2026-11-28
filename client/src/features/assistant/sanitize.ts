export const MAX_REQUEST_LENGTH = 600

const PATTERNS: RegExp[] = [
  /\S+@\S+\.\S+/g, // emails
  /\b[A-Za-z]{4}\s?\d{4}\s?\d{4}\b/g, // Quebec health insurance numbers (RAMQ)
  /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, // phone numbers
  /\b[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d\b/g, // full postal codes
  /\d{6,}/g, // other long numbers (file numbers, card numbers)
]

/**
 * Removes things that identify a person before the text leaves our server for the AI
 * provider, and caps the length. The assistant never needs them to pick a kind of care.
 */
export function sanitizeRequest(text: string): string {
  let clean = text.slice(0, MAX_REQUEST_LENGTH)
  for (const pattern of PATTERNS) clean = clean.replace(pattern, '[…]')
  return clean.replace(/\s+/g, ' ').trim()
}
