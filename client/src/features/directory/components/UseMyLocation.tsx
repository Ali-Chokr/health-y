import { useState } from 'react'
import { useI18n } from '@/i18n/context'
import { useHydrated } from '@/utils/useHydrated'
import { Button } from '@/components/ui/Button'

/**
 * Fills the form's hidden lat/lng fields from the browser's location and submits it.
 * Only rendered once JavaScript runs; without it, people type a postal code instead.
 */
export function UseMyLocation() {
  const { t } = useI18n()
  const hydrated = useHydrated()
  const [state, setState] = useState<'idle' | 'locating' | 'denied'>('idle')

  if (!hydrated || typeof navigator === 'undefined' || !('geolocation' in navigator)) return null

  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={state === 'locating'}
        onClick={(event) => {
          const form = event.currentTarget.form
          if (!form) return
          setState('locating')
          navigator.geolocation.getCurrentPosition(
            (position) => {
              const set = (name: string, value: string) => {
                const field = form.elements.namedItem(name)
                if (field instanceof HTMLInputElement) field.value = value
              }
              set('lat', position.coords.latitude.toFixed(5))
              set('lng', position.coords.longitude.toFixed(5))
              set('near', '')
              setState('idle')
              form.requestSubmit()
            },
            () => setState('denied'),
            { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
          )
        }}
      >
        ◎ {t(state === 'locating' ? 'find.form.locating' : 'find.form.useLocation')}
      </Button>
      {state === 'denied' && <p className="text-xs text-error">{t('find.form.locationDenied')}</p>}
    </div>
  )
}
