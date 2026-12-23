// Lista pronta de locais do Brasil, publicada junto com o app. Ela é montada a partir do
// OpenStreetMap por scripts/atualizar-locais.mjs e já traz nome, cidade e bairro, para
// que ninguém precise buscar os locais nem esperar consultas a serviços externos.
// Este arquivo não depende do navegador nem do armazenamento: o script também o usa.
import type { Feature, Place, PlaceType, WikiPhoto } from './types'

// Formato compacto do arquivo src/data/locais-brasil.json.
export interface BaseFile {
  generatedAt: number
  cities: [name: string, state: string][]
  hoods: string[]
  // [osmId curto, latitude, longitude, nome, origem do nome, tipo, recursos, cidade, bairro, rua,
  //  e, quando há, os outros itens do OpenStreetMap que são o mesmo lugar]
  places: [string, number, number, string, number, number, number, number, number, string, string[]?][]
  // Fotos do Wikimedia Commons: [arquivo, pasta, nome do lugar fotografado, item do Wikidata].
  // Elas são acrescentadas por scripts/atualizar-fotos.mjs.
  photos?: [string, string, string, string][]
  // osmId curto do local -> posição da foto em "photos"
  photoOf?: Record<string, number>
}

export const BASE_NAME_FROM = ['osm', 'area', 'street', 'generic'] as const
export const BASE_TYPES: PlaceType[] = ['academia_ar_livre', 'calistenia']
// A posição de cada recurso é o bit dele no número gravado no arquivo.
export const BASE_FEATURES: Feature[] = [
  'barra_fixa',
  'paralelas',
  'barras_baixas',
  'argolas',
  'espaldar',
  'banco_abdominal',
  'aparelhos',
  'iluminado',
  'coberto',
]

const KINDS: Record<string, string> = { n: 'node', w: 'way', r: 'relation' }

// "n123" no arquivo vira "node/123", o mesmo formato usado na importação pelo mapa.
export const fullOsmId = (short: string) => `${KINDS[short[0]]}/${short.slice(1)}`

// O id de um local da lista é sempre o mesmo, para que o endereço da página dele continue
// valendo entre uma abertura e outra do app.
export const baseId = (osmId: string) => `osm-${osmId.replace('/', '-')}`

export function decodeBase(file: BaseFile): Place[] {
  return file.places.map(([short, lat, lng, name, from, type, bits, cityIdx, hoodIdx, street, also]) => {
    const osmId = fullOsmId(short)
    const [city, state] = cityIdx >= 0 ? file.cities[cityIdx] : [undefined, undefined]
    const neighborhood = hoodIdx >= 0 ? file.hoods[hoodIdx] : undefined
    const photo = file.photos?.[file.photoOf?.[short] ?? -1]
    const wikiPhoto: WikiPhoto | undefined = photo && { file: photo[0], dir: photo[1], title: photo[2], qid: photo[3] }
    return {
      id: baseId(osmId),
      name,
      nameFrom: BASE_NAME_FROM[from],
      address: [street, neighborhood, city].filter(Boolean).join(', '),
      city,
      neighborhood,
      state: state || undefined,
      type: BASE_TYPES[type],
      lat,
      lng,
      features: BASE_FEATURES.filter((_, i) => bits & (1 << i)),
      notes: '',
      photos: [],
      createdAt: file.generatedAt,
      confirmedAt: null,
      confirmations: 0,
      reports: [],
      source: 'osm',
      osmId,
      ...(also ? { alsoOsmIds: also.map(fullOsmId) } : null),
      ...(wikiPhoto ? { wikiPhoto } : null),
    }
  })
}

// O caminho inverso, usado pelo script que monta o arquivo.
export interface BaseEntry {
  osmId: string
  lat: number
  lng: number
  name: string
  nameFrom: (typeof BASE_NAME_FROM)[number]
  type: PlaceType
  features: Feature[]
  city: string | null
  state: string | null
  neighborhood: string | null
  street: string | null
  alsoOsmIds?: string[]
}

export function encodeBase(entries: BaseEntry[], generatedAt: number): BaseFile {
  const cities: BaseFile['cities'] = []
  const hoods: string[] = []
  const cityIdx = new Map<string, number>()
  const hoodIdx = new Map<string, number>()
  const index = <T>(map: Map<string, number>, list: T[], key: string, value: T) => {
    if (!map.has(key)) map.set(key, list.push(value) - 1)
    return map.get(key)!
  }
  const short = (osmId: string) => osmId[0] + osmId.slice(osmId.indexOf('/') + 1)
  const round = (n: number) => Math.round(n * 1e5) / 1e5 // cerca de 1 metro
  const places: BaseFile['places'] = [...entries]
    .sort((a, b) => a.osmId.localeCompare(b.osmId))
    .map((e) => [
      short(e.osmId),
      round(e.lat),
      round(e.lng),
      e.name,
      BASE_NAME_FROM.indexOf(e.nameFrom),
      BASE_TYPES.indexOf(e.type),
      e.features.reduce((bits, f) => bits | (1 << BASE_FEATURES.indexOf(f)), 0),
      e.city ? index(cityIdx, cities, `${e.city}|${e.state ?? ''}`, [e.city, e.state ?? '']) : -1,
      e.neighborhood ? index(hoodIdx, hoods, e.neighborhood, e.neighborhood) : -1,
      e.street ?? '',
      ...(e.alsoOsmIds?.length ? [e.alsoOsmIds.map(short)] : []),
    ] as BaseFile['places'][number])
  return { generatedAt, cities, hoods, places }
}

// Todos os códigos do OpenStreetMap que um local da lista representa.
export const osmIdsOf = (p: Pick<Place, 'osmId' | 'alsoOsmIds'>) => [p.osmId!, ...(p.alsoOsmIds ?? [])]
