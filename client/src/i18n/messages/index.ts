import { admin } from './admin'
import { assistant } from './assistant'
import { auth } from './auth'
import { common } from './common'
import { demo } from './demo'
import { directory } from './directory'
import { home } from './home'
import { info } from './info'
import { me } from './me'
import { notifications } from './notifications'
import { orders } from './orders'
import { portal } from './portal'
import { provider } from './provider'

// Add each new message area to both lists.
const fr = { ...common.fr, ...auth.fr, ...home.fr, ...me.fr, ...directory.fr, ...provider.fr, ...admin.fr, ...info.fr, ...notifications.fr, ...portal.fr, ...orders.fr, ...assistant.fr, ...demo.fr }
const en: Record<keyof typeof fr, string> = {
  ...common.en,
  ...auth.en,
  ...home.en,
  ...me.en,
  ...directory.en,
  ...provider.en,
  ...admin.en,
  ...info.en,
  ...notifications.en,
  ...portal.en,
  ...orders.en,
  ...assistant.en,
  ...demo.en,
}

export type MessageKey = keyof typeof fr
export const MESSAGES = { fr, en } as const
