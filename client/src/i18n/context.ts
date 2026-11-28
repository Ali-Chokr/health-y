import { createContext, useContext } from 'react'
import { DEFAULT_LOCALE } from './config'
import { createTranslator, type Translator } from './translator'

export const I18nContext = createContext<Translator>(createTranslator(DEFAULT_LOCALE))

/** `const { t, tp, date } = useI18n()` */
export function useI18n(): Translator {
  return useContext(I18nContext)
}
