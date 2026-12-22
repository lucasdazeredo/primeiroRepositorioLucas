import L from 'leaflet'
import { useEffect, useRef } from 'react'
import { DEFAULT_CENTER, DEFAULT_ZOOM, type LatLng } from '../geo'
import type { Bounds } from '../osm'
import type { Place } from '../types'
import { PIN_COLORS, pinSvg } from './Icons'

export interface MapHandle {
  flyTo(p: LatLng, zoom?: number): void
  fitTo(points: LatLng[]): void
  bounds(): Bounds
  center(): LatLng
  zoom(): number
}

// Lembra a última posição do mapa enquanto o app está aberto.
export const lastView = { center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM }

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'

export function createBaseMap(el: HTMLElement, center: LatLng, zoom: number) {
  const map = L.map(el, { zoomControl: false, attributionControl: true }).setView(
    [center.lat, center.lng],
    zoom,
  )
  L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map)
  return map
}

interface Props {
  places: Place[]
  selectedId: string | null
  userPos: LatLng | null
  onSelect(id: string | null): void
  handle: React.RefObject<MapHandle | null>
}

export default function MapView({ places, selectedId, userPos, onSelect, handle }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const markers = useRef<L.LayerGroup | null>(null)
  const userMarker = useRef<L.CircleMarker | null>(null)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  useEffect(() => {
    const m = createBaseMap(el.current!, lastView.center, lastView.zoom)
    map.current = m
    markers.current = L.layerGroup().addTo(m)
    m.on('moveend', () => {
      const c = m.getCenter()
      lastView.center = { lat: c.lat, lng: c.lng }
      lastView.zoom = m.getZoom()
    })
    m.on('click', () => onSelectRef.current(null))
    handle.current = {
      flyTo: (p, zoom) => m.setView([p.lat, p.lng], zoom ?? Math.max(m.getZoom(), 15)),
      fitTo: (points) => {
        if (points.length) m.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [60, 60], maxZoom: 15 })
      },
      bounds: () => {
        const b = m.getBounds()
        return { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() }
      },
      center: () => {
        const c = m.getCenter()
        return { lat: c.lat, lng: c.lng }
      },
      zoom: () => m.getZoom(),
    }
    return () => {
      handle.current = null
      m.remove()
      map.current = null
    }
  }, [handle])

  useEffect(() => {
    const layer = markers.current
    if (!layer) return
    layer.clearLayers()
    for (const p of places) {
      const on = p.id === selectedId
      const pending = p.source === 'osm' && !p.confirmedAt
      const w = on ? 44 : 30
      const h = Math.round(w * 1.25)
      const icon = L.divIcon({
        className: `otb-pin${on ? ' otb-pin-on' : ''}`,
        html: pinSvg(...PIN_COLORS[on ? 'selected' : pending ? 'unconfirmed' : 'normal']),
        iconSize: [w, h],
        iconAnchor: [w / 2, h],
      })
      L.marker([p.lat, p.lng], { icon, title: p.name, alt: p.name, zIndexOffset: on ? 1000 : 0 })
        .on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          onSelectRef.current(p.id)
        })
        .addTo(layer)
    }
  }, [places, selectedId])

  useEffect(() => {
    const m = map.current
    if (!m) return
    userMarker.current?.remove()
    userMarker.current = null
    if (userPos) {
      userMarker.current = L.circleMarker([userPos.lat, userPos.lng], {
        radius: 8,
        color: '#fff',
        weight: 3,
        fillColor: '#2563EB',
        fillOpacity: 1,
      }).addTo(m)
    }
  }, [userPos])

  return <div ref={el} className="map" />
}
