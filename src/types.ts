export type PlaceType =
  | 'calistenia'
  | 'academia_ar_livre'
  | 'terceira_idade'
  | 'praca'
  | 'praia'
  | 'improvisado'
  | 'academia_paga'

export const PLACE_TYPES: { key: PlaceType; label: string }[] = [
  { key: 'calistenia', label: 'Parque de calistenia' },
  { key: 'academia_ar_livre', label: 'Academia ao ar livre' },
  { key: 'terceira_idade', label: 'Academia da 3ª idade' },
  { key: 'praca', label: 'Praça ou parque' },
  { key: 'praia', label: 'Praia' },
  { key: 'improvisado', label: 'Improvisado' },
  { key: 'academia_paga', label: 'Academia paga' },
]

// Academia particular com equipamento para calistenia: é o único tipo que cobra para treinar.
export const isPaid = (type: PlaceType) => type === 'academia_paga'

// Um local pode ter mais de um tipo (por exemplo, praça e parque de calistenia). `types` traz
// todos, na ordem da lista acima, e `type` é o primeiro. Locais antigos só têm `type`.
type Typed = { type: PlaceType; types?: PlaceType[] }
export const placeTypes = (p: Typed): PlaceType[] => (p.types?.length ? p.types : [p.type])
export const hasPaidType = (p: Typed) => placeTypes(p).some(isPaid)
// Põe os tipos escolhidos na ordem da lista, sem repetição.
export const sortTypes = (types: PlaceType[]) => PLACE_TYPES.map((t) => t.key).filter((k) => types.includes(k))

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
  | 'pista_corrida'
  | 'banheiro'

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
  { key: 'pista_corrida', label: 'Pista ou espaço para correr' },
  { key: 'banheiro', label: 'Banheiros' },
]

export const FEATURES = [...EQUIPMENT, ...CONDITIONS]

export const featureLabel = (k: Feature) => FEATURES.find((f) => f.key === k)?.label ?? k
export const typeLabel = (k: PlaceType) => PLACE_TYPES.find((t) => t.key === k)?.label ?? k
export const typesLabel = (p: Typed) => placeTypes(p).map(typeLabel).join(' · ')

// Qualidade do local: cada pessoa com conta dá uma nota de 1 a 5 em cada item, e o app
// mostra a média. Os itens são opcionais; vale avaliar só o que a pessoa conhece.
export type QualityKey = 'equipamentos' | 'conservacao' | 'limpeza' | 'seguranca' | 'banheiro_limpeza' | 'banheiro_conservacao'

// `needs`: o item só faz sentido quando o local tem aquilo (os banheiros, por exemplo).
export const QUALITY: { key: QualityKey; label: string; hint: string; needs?: Feature }[] = [
  { key: 'equipamentos', label: 'Estado dos equipamentos', hint: 'Barras firmes, sem ferrugem, nada quebrado' },
  { key: 'conservacao', label: 'Conservação do espaço', hint: 'Piso, pintura e manutenção do lugar' },
  { key: 'limpeza', label: 'Limpeza', hint: 'Lixo, mato e sujeira' },
  { key: 'seguranca', label: 'Segurança', hint: 'Movimento, iluminação e sensação de segurança' },
  { key: 'banheiro_limpeza', label: 'Limpeza dos banheiros', hint: 'Chão, vasos e pias limpos, com papel e sabão', needs: 'banheiro' },
  { key: 'banheiro_conservacao', label: 'Conservação dos banheiros', hint: 'Portas, trincos, descarga e torneiras funcionando', needs: 'banheiro' },
]

// Itens que valem para um local. Nos locais da lista que vem com o app ninguém marca o que
// existe lá, então `unknown` mantém os itens que dependem de algo (com um aviso na tela).
export const qualityFor = (features: readonly Feature[], unknown = false) =>
  QUALITY.filter((q) => !q.needs || unknown || features.includes(q.needs))

export const SCORE_LABELS = ['Péssimo', 'Ruim', 'Regular', 'Bom', 'Ótimo'] as const
// Nome da nota para uma média: 4,4 é "Bom", 4,5 já é "Ótimo".
export const scoreLabel = (score: number) => SCORE_LABELS[Math.min(5, Math.max(1, Math.round(score))) - 1]

export type Scores = Partial<Record<QualityKey, number>>

export interface Quality {
  // Quantas pessoas avaliaram o local.
  count: number
  // Média de todos os itens avaliados, de 1 a 5.
  overall: number
  // Média de cada item (só os que alguém avaliou).
  avg: Scores
  // A avaliação de quem está logado neste aparelho.
  mine?: Scores
}

// Valores em centavos, para não haver erro de arredondamento.
export const formatPrice = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: cents % 100 ? 2 : 0 })

// "25", "25,5", "R$ 1.200,00" viram centavos. Vazio vira null; texto que não é valor, NaN.
export function parsePrice(text: string): number | null {
  const clean = text.replace(/r\$/i, '').replace(/\s/g, '')
  if (!clean) return null
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(clean)) return NaN
  const normal = /,/.test(clean) ? clean.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(clean) ? clean.replace(/\./g, '') : clean
  return Math.round(Number(normal) * 100)
}

export const MAX_PRICE_CENTS = 10_000_00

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
  // Todos os tipos do local, quando há mais de um. O primeiro é igual a `type`.
  types?: PlaceType[]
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
  // Só em academia paga, em centavos. Os dois são opcionais.
  priceDay?: number
  priceMonth?: number
  // Avaliações da comunidade (vêm do banco compartilhado).
  quality?: Quality
}

export const NO_CITY = 'Cidade não identificada'

export const cityLabel = (p: Pick<Place, 'city' | 'state'>) =>
  p.city ? (p.state ? `${p.city}, ${p.state}` : p.city) : NO_CITY

export const NO_NEIGHBORHOOD = 'Bairro não identificado'
export const neighborhoodLabel = (p: Pick<Place, 'neighborhood'>) => p.neighborhood ?? NO_NEIGHBORHOOD
