/**
 * The result of a form that works with and without JavaScript.
 *
 * With JavaScript, a `fetcher.Form` puts the action's result in `fetcher.data`. Without it,
 * the browser posts the form normally and the result arrives as the page's `actionData`.
 * Actions return an `intent` so each form only shows its own result.
 */
export function formResult<T extends { intent?: string }>(
  fetcherData: T | undefined,
  actionData: T | undefined | null,
  intent: string,
): T | undefined {
  if (fetcherData) return fetcherData
  return actionData && actionData.intent === intent ? actionData : undefined
}
