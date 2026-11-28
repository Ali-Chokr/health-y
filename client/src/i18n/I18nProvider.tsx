import { useMemo, type ReactNode } from 'react'
import type { Locale } from './config'
import { I18nContext } from './context'
import { createTranslator } from './translator'

/** Makes the visitor's language (decided on the server, see locale.server.ts) available to every component. */
export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const translator = useMemo(() => createTranslator(locale), [locale])
  return <I18nContext.Provider value={translator}>{children}</I18nContext.Provider>
}
