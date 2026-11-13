import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/**
 * False during server rendering and the first client render, true afterwards.
 * Use it to show controls that need JavaScript (they'd do nothing before hydration).
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
}
