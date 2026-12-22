import { areaNameFor, isGenericName, toNamedArea, type NamedArea, type OsmElement } from './placeName'
import { getPlaces, newId, updatePlaces } from './store'
import { typeLabel, type Feature, type Place, type PlaceType } from './types'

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

// Nome do local: o que o item tem no OpenStreetMap, se disser onde fica; senão, o da
// praça ou parque onde ele está; senão, só o tipo (a rua entra depois, em store.ts).
export function osmToPlace(el: OsmElement, areas: NamedArea[] = [], now = Date.now()): Place | null {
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
  const own = isGenericName(tags.name) ? null : tags.name!.trim()
  const area = own ? null : areaNameFor({ lat, lon: lng }, areas)
  return {
    id: newId(),
    name: own ?? area ?? typeLabel(type),
    nameFrom: own ? 'osm' : area ? 'area' : 'generic',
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

const GYMS = (bbox: string) =>
  `(nwr["leisure"="fitness_station"](${bbox});nwr["sport"~"calisthenics"](${bbox});)->.g;`

// Praças, parques e afins com nome: os que contêm os itens de .g e os que estão a poucos metros.
const AREA_FILTERS = [
  '["leisure"~"^(park|garden|recreation_ground|sports_centre)$"]',
  '["place"="square"]',
  '["highway"="pedestrian"]',
  '["landuse"="recreation_ground"]',
  '["natural"="beach"]',
]
const AREAS =
  '(.g;.g>;)->.n;.n is_in->.a;(' +
  AREA_FILTERS.map(
    (f) => `way(pivot.a)["name"]${f};relation(pivot.a)["name"]${f};nwr["name"]${f}(around.g:40);`,
  ).join('') +
  ');out geom;'

async function overpass(query: string): Promise<OsmElement[]> {
  let lastError: unknown
  for (const server of SERVERS) {
    try {
      const res = await fetch(server, {
        method: 'POST',
        body: new URLSearchParams({ data: `[out:json][timeout:25];${query}` }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return ((await res.json()) as { elements: OsmElement[] }).elements
    } catch (e) {
      lastError = e
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Falha ao consultar o OpenStreetMap')
}

const isGym = (el: OsmElement) =>
  !el.geometry && !el.members && (el.tags?.leisure === 'fitness_station' || !!el.tags?.sport?.includes('calisthenics'))

const namedAreas = (els: OsmElement[]) =>
  els.filter((el) => !isGym(el)).map(toNamedArea).filter((a): a is NamedArea => a != null)

export async function fetchOsmPlaces(b: Bounds): Promise<Place[]> {
  const bbox = `${b.south},${b.west},${b.north},${b.east}`
  const gyms = `${GYMS(bbox)}.g out center tags;`
  let els: OsmElement[]
  try {
    els = await overpass(gyms + AREAS)
  } catch {
    // Se a busca das praças e parques falhar, importa mesmo assim; os nomes são
    // corrigidos depois por fixOsmNames.
    els = await overpass(gyms)
    return toPlaces(els, []).map((p) => (p.nameFrom === 'generic' ? { ...p, nameFrom: undefined } : p))
  }
  return toPlaces(els, namedAreas(els))
}

function toPlaces(els: OsmElement[], areas: NamedArea[]) {
  const seen = new Set<string>()
  const out: Place[] = []
  for (const el of els) {
    if (!isGym(el)) continue
    const p = osmToPlace(el, areas)
    if (p && !seen.has(p.osmId!)) {
      seen.add(p.osmId!)
      out.push(p)
    }
  }
  return out
}

// Locais importados antes desta versão ficaram só com o nome do tipo ("Academia ao ar
// livre"). Aqui eles ganham o nome da praça ou parque onde ficam. Só mexe em locais
// importados cujo nome ainda é genérico; nomes digitados por alguém não são alterados.
const needsName = (p: Place) => p.source === 'osm' && !!p.osmId && p.nameFrom == null && isGenericName(p.name)

let fixing = false
export async function fixOsmNames() {
  if (fixing) return
  fixing = true
  try {
    const pending = getPlaces().filter(needsName)
    for (let i = 0; i < pending.length; i += 200) {
      const chunk = pending.slice(i, i + 200)
      const ids = (kind: string) =>
        chunk
          .filter((p) => p.osmId!.startsWith(`${kind}/`))
          .map((p) => Number(p.osmId!.slice(kind.length + 1)))
          .filter(Number.isFinite)
      const byId = ['node', 'way', 'relation']
        .map((kind) => [kind, ids(kind)] as const)
        .filter(([, list]) => list.length)
        .map(([kind, list]) => `${kind}(id:${list.join(',')});`)
        .join('')
      if (!byId) continue
      const areas = namedAreas(await overpass(`(${byId})->.g;${AREAS}`))
      const done = new Set(chunk.map((p) => p.id))
      await updatePlaces((p) => {
        if (!done.has(p.id) || !needsName(p)) return p
        const area = areaNameFor({ lat: p.lat, lon: p.lng }, areas)
        return area ? { ...p, name: area, nameFrom: 'area' } : { ...p, name: typeLabel(p.type), nameFrom: 'generic' }
      })
    }
  } catch {
    // sem rede ou serviço fora do ar: tenta de novo na próxima abertura
  } finally {
    fixing = false
  }
}
