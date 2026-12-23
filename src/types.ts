export type PlaceType =
  | 'calistenia'
  | 'academia_ar_livre'
  | 'terceira_idade'
  | 'praca'
  | 'praia'
  | 'improvisado'

export const PLACE_TYPES: { key: PlaceType; label: string }[] = [
  { key: 'calistenia', label: 'Parque de calistenia' },
  { key: 'academia_ar_livre', label: 'Academia ao ar livre' },
  { key: 'terceira_idade', label: 'Academia da 3ª idade' },
  { key: 'praca', label: 'Praça ou parque' },
  { key: 'praia', label: 'Praia' },
  { key: 'improvisado', label: 'Improvisado' },
]

export type Feature =
  | 'barra_fixa'
  | 'paralelas'
  | 'barras_baixas'
  | 'argolas'
  | 'espaldar'
  | 'banco_abdominal'
  | 'aparelhos'
  | 'iluminado'
  | 'bebedouro'
  | 'coberto'

export const EQUIPMENT: { key: Feature; label: string }[] = [
  { key: 'barra_fixa', label: 'Barra fixa' },
  { key: 'paralelas', label: 'Paralelas' },
  { key: 'barras_baixas', label: 'Barras baixas' },
  { key: 'argolas', label: 'Ponto p/ argolas' },
  { key: 'espaldar', label: 'Espaldar' },
  { key: 'banco_abdominal', label: 'Banco abdominal' },
  { key: 'aparelhos', label: 'Aparelhos de ginástica' },
]

export const CONDITIONS: { key: Feature; label: string }[] = [
  { key: 'iluminado', label: 'Iluminado à noite' },
  { key: 'bebedouro', label: 'Bebedouro' },
  { key: 'coberto', label: 'Coberto' },
]

export const FEATURES = [...EQUIPMENT, ...CONDITIONS]

export const featureLabel = (k: Feature) => FEATURES.find((f) => f.key === k)?.label ?? k
export const typeLabel = (k: PlaceType) => PLACE_TYPES.find((t) => t.key === k)?.label ?? k

export interface Report {
  id: string
  text: string
  createdAt: number
}

// Foto do lugar onde o local fica (praça, parque ou praia), do Wikimedia Commons: a imagem
// que a Wikipédia usa para ele. Não é foto enviada por quem usa o app e pode não mostrar
// os aparelhos.
export interface WikiPhoto {
  file: string // nome do arquivo no Wikimedia Commons
  dir: string // pasta do arquivo no Commons (início do MD5 do nome)
  title: string // nome do lugar fotografado
  qid: string // item do Wikidata do lugar
}

export interface Place {
  id: string
  name: string
  address?: string
  city?: string
  neighborhood?: string
  state?: string
  type: PlaceType
  lat: number
  lng: number
  features: Feature[]
  notes: string
  photos: string[]
  createdAt: number
  confirmedAt: number | null
  confirmations: number
  reports: Report[]
  source: 'user' | 'osm'
  osmId?: string
  // Só nos locais da lista que vem com o app: os outros itens do OpenStreetMap que são
  // o mesmo lugar (por exemplo, cada aparelho da mesma praça mapeado separadamente).
  alsoOsmIds?: string[]
  // De onde veio o nome de um local importado: do próprio item no OpenStreetMap ('osm'),
  // da praça ou parque onde ele fica ('area'), da rua ou bairro ('street'), ou ainda
  // sem nada além do tipo ('generic'). Sem valor: ainda não foi verificado.
  nameFrom?: 'osm' | 'area' | 'street' | 'generic'
  wikiPhoto?: WikiPhoto
  // Local do banco compartilhado (enviado por alguém com conta), e não só deste aparelho.
  shared?: boolean
  // Situação do envio: 'pending' só quem enviou vê, até a aprovação.
  status?: 'pending' | 'approved' | 'rejected'
  // Enviado pela pessoa que está logada neste aparelho.
  mine?: boolean
  author?: string
  // Fotos desta pessoa neste local que ainda esperam aprovação.
  pendingPhotos?: number
}

export const NO_CITY = 'Cidade não identificada'

export const cityLabel = (p: Pick<Place, 'city' | 'state'>) =>
  p.city ? (p.state ? `${p.city}, ${p.state}` : p.city) : NO_CITY

export const NO_NEIGHBORHOOD = 'Bairro não identificado'
export const neighborhoodLabel = (p: Pick<Place, 'neighborhood'>) => p.neighborhood ?? NO_NEIGHBORHOOD
