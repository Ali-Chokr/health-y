/**
 * Declares one area's messages in both languages, side by side.
 * TypeScript rejects the file if English is missing a French key or has an extra one.
 *
 * Placeholders use `{name}`. Plurals use two keys: `key.one` and `key.other`.
 */
export function defineMessages<const T extends Record<string, string>>(messages: {
  fr: T
  en: { [K in keyof T]: string }
}) {
  return messages
}
