import { newId } from './store'
import type { Feature, Place, PlaceType } from './types'

const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]

export interface Bounds {
  south: number
  west: number
  north: number
  east: number
}

interface OsmElement {
  type: string
  id: number
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags?: Record<string, string>
}

const STATION_FEATURES: Record<string, Feature> = {
  horizontal_bar: 'barra_fixa',
  'horizontal_bar;parallel_bars': 'barra_fixa',
  parallel_bars: 'paralelas',
  rings: 'argolas',
  wall_bars: 'espaldar',
  'sit-up': 'banco_abdominal',
  push_up: 'barras_baixas',
  'push-up': 'barras_baixas',
}

export function osmToPlace(el: OsmElement, now = Date.now()): Place | null {
  const lat = el.lat ?? el.center?.lat
  const lng = el.lon ?? el.center?.lon
  if (lat == null || lng == null) return null
  const tags = el.tags ?? {}
  const features = new Set<Feature>()
  for (const part of (tags.fitness_station ?? '').split(';')) {
    const f = STATION_FEATURES[part.trim()]
    if (f) features.add(f)
  }
  if (tags.lit === 'yes') features.add('iluminado')
  if (tags.covered === 'yes') features.add('coberto')
  const type: PlaceType = tags.sport?.includes('calisthenics') ? 'calistenia' : 'academia_ar_livre'
  if (features.size === 0 && type === 'academia_ar_livre') features.add('aparelhos')
  return {
    id: newId(),
    name: tags.name ?? (type === 'calistenia' ? 'Parque de calistenia' : 'Academia ao ar livre'),
    type,
    lat,
    lng,
    features: [...features],
    notes: '',
    photos: [],
    createdAt: now,
    confirmedAt: null,
    confirmations: 0,
    reports: [],
    source: 'osm',
    osmId: `${el.type}/${el.id}`,
  }
}

export async function fetchOsmPlaces(b: Bounds): Promise<Place[]> {
  const bbox = `${b.south},${b.west},${b.north},${b.east}`
  const query = `[out:json][timeout:25];(nwr["leisure"="fitness_station"](${bbox});nwr["sport"~"calisthenics"](${bbox}););out center tags;`
  let lastError: unknown
  for (const server of SERVERS) {
    try {
      const res = await fetch(server, {
        method: 'POST',
        body: new URLSearchParams({ data: query }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = (await res.json()) as { elements: OsmElement[] }
      const seen = new Set<string>()
      const out: Place[] = []
      for (const el of json.elements) {
        const p = osmToPlace(el)
        if (p && !seen.has(p.osmId!)) {
          seen.add(p.osmId!)
          out.push(p)
        }
      }
      return out
    } catch (e) {
      lastError = e
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Falha ao consultar o OpenStreetMap')
}
