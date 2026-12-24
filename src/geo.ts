export interface LatLng {
  lat: number
  lng: number
}

// O mapa abre mostrando o Brasil inteiro: os locais da lista ficam espalhados pelo país.
export const DEFAULT_CENTER: LatLng = { lat: -15.5, lng: -50 }
export const DEFAULT_ZOOM = 4

export function distanceKm(a: LatLng, b: LatLng) {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function formatDistance(km: number) {
  if (km < 1) return `${Math.round(km * 1000 / 10) * 10} m`
  return `${km.toFixed(1).replace('.', ',')} km`
}

export function timeAgo(ts: number, now = Date.now()) {
  const min = Math.floor((now - ts) / 60000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h} h`
  const d = Math.floor(h / 24)
  if (d < 30) return `há ${d} ${d === 1 ? 'dia' : 'dias'}`
  const m = Math.floor(d / 30)
  if (m < 12) return `há ${m} ${m === 1 ? 'mês' : 'meses'}`
  const y = Math.floor(d / 365)
  return `há ${y} ${y === 1 ? 'ano' : 'anos'}`
}

export function locate(): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Este aparelho não informa a localização.'))
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => reject(new Error('Não foi possível obter sua localização. Verifique a permissão do navegador.')),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  })
}

export const directionsUrl = (p: LatLng) =>
  `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`

// Abre o ponto do local no Google Maps (o mapa com o marcador, não a rota).
export const mapsUrl = (p: LatLng) =>
  `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`

// Converte um endereço digitado em coordenadas, usando a busca do OpenStreetMap (Nominatim).
export async function geocode(address: string, near: LatLng): Promise<LatLng | null> {
  const d = 0.5
  const params = new URLSearchParams({
    q: address,
    format: 'jsonv2',
    limit: '1',
    countrycodes: 'br',
    'accept-language': 'pt-BR',
    viewbox: `${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`,
  })
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const hits = (await res.json()) as { lat: string; lon: string }[]
  if (!hits.length) return null
  return { lat: Number(hits[0].lat), lng: Number(hits[0].lon) }
}

export interface PlaceInfo {
  address: string | null
  street: string | null
  city: string | null
  neighborhood: string | null
  state: string | null
}

// Descobre endereço, bairro, cidade e UF de um ponto, pela busca do OpenStreetMap (Nominatim).
export async function reverseGeocode(p: LatLng): Promise<PlaceInfo> {
  const params = new URLSearchParams({
    lat: String(p.lat),
    lon: String(p.lng),
    format: 'jsonv2',
    zoom: '18',
    'accept-language': 'pt-BR',
  })
  const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return parseAddress(((await res.json()) as { address?: Record<string, string> }).address ?? {})
}

// Lê o endereço devolvido pelo Nominatim. Separado da consulta para que a lista de locais
// que vem com o app (scripts/atualizar-locais.mjs) use exatamente a mesma regra.
export function parseAddress(a: Record<string, string>): PlaceInfo {
  const city = a.city ?? a.town ?? a.village ?? a.municipality ?? null
  const iso = a['ISO3166-2-lvl4']
  const state = iso?.startsWith('BR-') ? iso.slice(3) : (a.state ?? null)
  const road = a.road ?? a.pedestrian ?? a.footway ?? null
  const street = [road, a.house_number].filter(Boolean).join(', ')
  const neighborhood = a.suburb ?? a.neighbourhood ?? a.quarter ?? a.city_district ?? null
  const address = [street, neighborhood, city].filter(Boolean).join(', ') || null
  return { address, street: road, city, neighborhood, state }
}

// ---------- Sugestões de endereço ----------

export interface AddressSuggestion {
  // Texto que vai para o campo de endereço.
  label: string
  // As duas linhas mostradas na lista: o lugar ou a rua, e onde fica.
  title: string
  where: string
  lat: number
  lng: number
  city: string | null
  neighborhood: string | null
  state: string | null
}

const UF: Record<string, string> = {
  Acre: 'AC', Alagoas: 'AL', Amapá: 'AP', Amazonas: 'AM', Bahia: 'BA', Ceará: 'CE', 'Distrito Federal': 'DF',
  'Espírito Santo': 'ES', Goiás: 'GO', Maranhão: 'MA', 'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS',
  'Minas Gerais': 'MG', Pará: 'PA', Paraíba: 'PB', Paraná: 'PR', Pernambuco: 'PE', Piauí: 'PI',
  'Rio de Janeiro': 'RJ', 'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS', Rondônia: 'RO', Roraima: 'RR',
  'Santa Catarina': 'SC', 'São Paulo': 'SP', Sergipe: 'SE', Tocantins: 'TO',
}

interface PhotonFeature {
  properties: Record<string, string | undefined>
  geometry: { coordinates: [number, number] }
}

// Lê uma resposta do Photon. Separado da consulta para poder ser testado sozinho.
export function parseSuggestions(features: PhotonFeature[], max = 5): AddressSuggestion[] {
  const out: AddressSuggestion[] = []
  const seen = new Set<string>()
  for (const f of features) {
    const p = f.properties
    if (p.countrycode !== 'BR') continue
    const street = [p.street, p.housenumber].filter(Boolean).join(', ')
    // Cidade, estado ou bairro como resultado: o nome dele é o próprio lugar.
    const isArea = ['city', 'state', 'district', 'county', 'locality'].includes(p.type ?? '')
    const city = p.type === 'city' ? (p.name ?? null) : (p.city ?? p.county ?? null)
    const neighborhood = p.type === 'district' || p.type === 'locality' ? (p.name ?? null) : (p.district ?? p.locality ?? null)
    const state = p.type === 'state' ? (p.name ?? null) : (p.state ?? null)
    const uf = state ? (UF[state] ?? state) : null
    const title = p.name || street
    if (!title) continue
    // Lugar com nome próprio (parque, praça, comércio): a rua dele vai na segunda linha.
    const inStreet = street && !isArea && !title.startsWith(p.street ?? street) ? street : ''
    const place = [inStreet, isArea ? '' : neighborhood, p.type === 'city' ? '' : city].filter(Boolean).join(', ')
    const where = [place, p.type === 'state' ? '' : uf].filter(Boolean).join(' - ')
    // No campo vai o endereço: a rua quando existe, senão o nome do lugar.
    const label = [inStreet || title, isArea ? '' : neighborhood, p.type === 'city' ? '' : city].filter(Boolean).join(', ')
    const key = `${title}|${where}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ label, title, where, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], city, neighborhood, state: uf })
    if (out.length === max) break
  }
  return out
}

// Sugestões enquanto a pessoa digita o endereço, pelo Photon (photon.komoot.io): gratuito,
// sem chave e feito para isso. A busca do Nominatim, usada no resto do app, proíbe esse uso.
export async function suggestAddresses(text: string, near: LatLng, signal?: AbortSignal): Promise<AddressSuggestion[]> {
  const params = new URLSearchParams({
    q: text,
    limit: '8',
    lat: String(near.lat),
    lon: String(near.lng),
    // Só o Brasil (com folga), igual à conferência do servidor.
    bbox: '-75,-35,-32,6.5',
  })
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return parseSuggestions(((await res.json()) as { features?: PhotonFeature[] }).features ?? [])
}
