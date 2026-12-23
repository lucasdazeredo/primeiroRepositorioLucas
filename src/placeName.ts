// Escolha do nome de um local importado do OpenStreetMap.
// O nome deve ser o do lugar onde o equipamento fica (praça, parque...), não o do equipamento.
// Este arquivo não depende do navegador nem do armazenamento, para poder ser testado sozinho.

export interface OsmPoint {
  lat: number
  lon: number
}

export interface OsmElement {
  type: string
  id: number
  lat?: number
  lon?: number
  center?: OsmPoint
  tags?: Record<string, string>
  geometry?: (OsmPoint | null)[]
  members?: { type: string; role?: string; geometry?: (OsmPoint | null)[] }[]
}

// Praça, parque e afins que podem dar nome a um local.
export interface NamedArea {
  name: string
  rank: number // 0 = praça ou parque; 1 = outros espaços (jardim, centro esportivo, praia)
  size: number // área aproximada da caixa que envolve o espaço, para preferir o menor
  rings: OsmPoint[][] // contornos; vazio quando o espaço está no mapa só como um ponto
  point?: OsmPoint
}

// Distância máxima para usar o nome de uma praça ou parque quando o equipamento
// está mapeado logo ao lado, e não dentro do contorno.
export const NEAR_METERS = 40

export const plainName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

// Nomes que só dizem o que o equipamento é, e não onde ele fica.
const GENERIC = new Set(
  [
    'academia',
    'academia ao ar livre',
    'academia ar livre',
    'academia a ceu aberto',
    'academia de ginastica ao ar livre',
    'academia da terceira idade',
    'academia da 3 idade',
    'academia da 3a idade',
    'academia da melhor idade',
    'academia do idoso',
    'academia popular',
    'academia publica',
    'academia da saude',
    'academia da cidade',
    'academia da praca',
    'ati',
    'aal',
    'pec',
    'aparelhos de ginastica',
    'equipamentos de ginastica',
    'aparelhos de exercicio',
    'ginastica',
    'calistenia',
    'parque de calistenia',
    'area de calistenia',
    'estacao de calistenia',
    'estacao de ginastica',
    'barra',
    'barras',
    'barra fixa',
    'barras fixas',
    'barras paralelas',
    'paralelas',
    'fitness',
    'outdoor gym',
    'gym',
    'street workout',
    'workout',
  ].map(plainName),
)

export const isGenericName = (name: string | undefined | null) => !name || !plainName(name) || GENERIC.has(plainName(name))

const AREA_LEISURE: Record<string, number> = {
  park: 0,
  garden: 1,
  recreation_ground: 1,
  sports_centre: 1,
}

export function areaRank(tags: Record<string, string>): number | null {
  if (tags.place === 'square') return 0
  if (tags.leisure && tags.leisure in AREA_LEISURE) return AREA_LEISURE[tags.leisure]
  if (tags.highway === 'pedestrian') return 0
  if (tags.landuse === 'recreation_ground') return 1
  if (tags.natural === 'beach') return 1
  return null
}

const clean = (ring: (OsmPoint | null)[] | undefined) => (ring ?? []).filter((p): p is OsmPoint => p != null)

export function toNamedArea(el: OsmElement): NamedArea | null {
  const tags = el.tags ?? {}
  const name = tags.name?.trim()
  const rank = areaRank(tags)
  if (!name || rank == null || isGenericName(name)) return null
  let rings: OsmPoint[][] = []
  if (el.type === 'way') rings = [clean(el.geometry)]
  else if (el.type === 'relation')
    rings = (el.members ?? []).filter((m) => m.type === 'way').map((m) => clean(m.geometry))
  rings = rings.filter((r) => r.length >= 2)
  if (rings.length) {
    let s = 90, n = -90, w = 180, e = -180
    for (const r of rings)
      for (const p of r) {
        s = Math.min(s, p.lat)
        n = Math.max(n, p.lat)
        w = Math.min(w, p.lon)
        e = Math.max(e, p.lon)
      }
    return { name, rank, size: (n - s) * (e - w), rings }
  }
  if (el.type === 'node' && el.lat != null && el.lon != null)
    return { name, rank, size: 0, rings: [], point: { lat: el.lat, lon: el.lon } }
  return null
}

// Ponto dentro do contorno, pela regra par-ímpar. Funciona com os pedaços de um
// contorno fora de ordem e com buracos, porque só conta os cruzamentos.
export function contains(area: NamedArea, p: OsmPoint) {
  let inside = false
  for (const ring of area.rings) {
    for (let i = 0; i + 1 < ring.length; i++) {
      const a = ring[i]
      const b = ring[i + 1]
      if (a.lat > p.lat !== b.lat > p.lat) {
        const x = a.lon + ((p.lat - a.lat) / (b.lat - a.lat)) * (b.lon - a.lon)
        if (p.lon < x) inside = !inside
      }
    }
  }
  return inside
}

// Distância em metros até o contorno (ou até o ponto) do espaço.
export function distanceMeters(area: NamedArea, p: OsmPoint) {
  const kLat = 111320
  const kLon = 111320 * Math.cos((p.lat * Math.PI) / 180)
  const xy = (q: OsmPoint) => [(q.lon - p.lon) * kLon, (q.lat - p.lat) * kLat]
  let best = Infinity
  if (area.point) {
    const [x, y] = xy(area.point)
    best = Math.hypot(x, y)
  }
  for (const ring of area.rings) {
    for (let i = 0; i + 1 < ring.length; i++) {
      const [ax, ay] = xy(ring[i])
      const [bx, by] = xy(ring[i + 1])
      const dx = bx - ax
      const dy = by - ay
      const len = dx * dx + dy * dy
      const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
    }
  }
  return best
}

// Nome da praça ou parque onde o ponto está. Se não estiver dentro de nenhum,
// vale o mais próximo que esteja a poucos metros. Sem nenhum dos dois, devolve null.
export function areaNameFor(p: OsmPoint, areas: NamedArea[]): string | null {
  const inside = areas.filter((a) => a.rings.length && contains(a, p))
  if (inside.length) {
    inside.sort((a, b) => a.rank - b.rank || a.size - b.size)
    return inside[0].name
  }
  let best: NamedArea | null = null
  let bestD = NEAR_METERS
  for (const a of areas) {
    const d = distanceMeters(a, p)
    if (d <= bestD) {
      best = a
      bestD = d
    }
  }
  return best?.name ?? null
}

// Alternativa quando não há praça nem parque identificável: o tipo do local e a rua
// (ou o bairro). Não inventa um nome próprio.
export function fallbackName(typeName: string, street: string | null, neighborhood: string | null) {
  const where = street || neighborhood
  return where ? `${typeName} – ${where}` : typeName
}
