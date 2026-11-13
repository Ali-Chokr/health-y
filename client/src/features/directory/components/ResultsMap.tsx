import { useEffect, useRef } from 'react'
import 'leaflet/dist/leaflet.css'

export type MapPoint = { id: string; name: string; lat: number; lng: number }

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/**
 * Map of the results (OpenStreetMap tiles). Leaflet only runs in the browser, so it's
 * loaded on demand. For production traffic, switch to a tile provider with an SLA.
 */
export default function ResultsMap({
  points,
  center,
  label,
  youLabel,
}: {
  points: MapPoint[]
  center: { lat: number; lng: number } | null
  label: string
  youLabel: string
}) {
  const container = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    let map: import('leaflet').Map | undefined

    void import('leaflet').then((L) => {
      if (cancelled || !container.current) return
      map = L.map(container.current, { scrollWheelZoom: false })
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map)

      const bounds = L.latLngBounds([])
      for (const point of points) {
        L.circleMarker([point.lat, point.lng], { radius: 8, color: '#115e59', weight: 2, fillColor: '#14b8a6', fillOpacity: 0.9 })
          .addTo(map)
          .bindPopup(`<a href="/providers/${point.id}">${escapeHtml(point.name)}</a>`)
        bounds.extend([point.lat, point.lng])
      }
      if (center) {
        L.circleMarker([center.lat, center.lng], { radius: 7, color: '#1f2a2a', weight: 3, fillColor: '#ffffff', fillOpacity: 1 })
          .addTo(map)
          .bindTooltip(escapeHtml(youLabel))
        bounds.extend([center.lat, center.lng])
      }
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 15 })
      else map.setView([45.52, -73.6], 11)
    })

    return () => {
      cancelled = true
      map?.remove()
    }
  }, [points, center, youLabel])

  return <div ref={container} role="region" aria-label={label} className="h-80 w-full overflow-hidden rounded-xl border border-line" />
}
