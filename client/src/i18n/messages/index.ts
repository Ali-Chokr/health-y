import { auth } from './auth'
import { common } from './common'
import { home } from './home'
import { me } from './me'

// Add each new message area to both lists.
const fr = { ...common.fr, ...auth.fr, ...home.fr, ...me.fr }
const en: Record<keyof typeof fr, string> = { ...common.en, ...auth.en, ...home.en, ...me.en }

export type MessageKey = keyof typeof fr
export const MESSAGES = { fr, en } as const
