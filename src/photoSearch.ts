// Busca de fotos do local na internet, para o administrador completar um local sem foto.
// As fotos que podem ser copiadas para o app vêm do Wikimedia Commons, o banco de imagens da
// Wikipédia: lá tudo tem licença livre, e o autor e a licença vão junto com a foto.
// Google e outros sites só são abertos em outra aba, porque as fotos de lá têm dono.
import type { PhotoCredit } from './api'
import type { LatLng } from './geo'
import { compressPhoto } from './photo'
import { text } from './wikiPhoto'

export interface FoundPhoto {
  title: string // "File:Nome.jpg"
  thumb: string
  credit: PhotoCredit
  // Achada pela posição no mapa (e não pelo nome).
  nearby: boolean
}

type Meta = Record<string, { value?: string } | undefined>
interface Info {
  thumburl?: string
  descriptionurl?: string
  mime?: string
  width?: number
  extmetadata?: Meta
}
interface Page {
  title: string
  index?: number
  imageinfo?: Info[]
}

const API = 'https://commons.wikimedia.org/w/api.php'
const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
// Fotos pequenas demais ficam ruins na página do local.
const MIN_WIDTH = 640

async function query(params: Record<string, string>, width: number): Promise<Page[]> {
  const all = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    prop: 'imageinfo',
    iiprop: 'url|mime|size|extmetadata',
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl',
    iiurlwidth: String(width),
    ...params,
  })
  const res = await fetch(`${API}?${all}`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as { query?: { pages?: Record<string, Page> } }
  return Object.values(data.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
}

const https = (url: string | undefined) => (/^https?:\/\/\S+$/.test(url ?? '') ? url!.replace(/^http:/, 'https:') : '')

function found(page: Page, nearby: boolean): FoundPhoto | null {
  const info = page.imageinfo?.[0]
  if (!info?.thumburl || !info.descriptionurl || !PHOTO_TYPES.has(info.mime ?? '') || (info.width ?? 0) < MIN_WIDTH) return null
  const meta = info.extmetadata ?? {}
  return {
    title: page.title,
    thumb: info.thumburl,
    nearby,
    credit: {
      author: text(meta.Artist?.value).slice(0, 80),
      license: text(meta.LicenseShortName?.value).slice(0, 40),
      licenseUrl: https(meta.LicenseUrl?.value),
      source: https(info.descriptionurl),
    },
  }
}

// Procura pelo texto (nome do local e cidade) e, junto, as fotos tiradas a até 500 m do ponto.
// As achadas pelo nome vêm primeiro. Se uma das duas buscas falhar, vale a outra.
export async function searchCommonsPhotos(words: string, near: LatLng): Promise<FoundPhoto[]> {
  const byName = words.trim()
    ? query({ generator: 'search', gsrsearch: `filetype:bitmap ${words.trim()}`, gsrnamespace: '6', gsrlimit: '18' }, 330)
    : Promise.resolve([])
  const byPlace = query(
    { generator: 'geosearch', ggscoord: `${near.lat}|${near.lng}`, ggsradius: '500', ggsnamespace: '6', ggslimit: '18' },
    330,
  )
  const [named, around] = await Promise.allSettled([byName, byPlace])
  if (named.status === 'rejected' && around.status === 'rejected') throw named.reason
  const seen = new Set<string>()
  const out: FoundPhoto[] = []
  for (const [result, nearby] of [[named, false], [around, true]] as const) {
    if (result.status !== 'fulfilled') continue
    for (const page of result.value) {
      const photo = found(page, nearby)
      if (!photo || seen.has(photo.title)) continue
      seen.add(photo.title)
      out.push(photo)
    }
  }
  return out
}

// Baixa a foto escolhida em tamanho bom para a página do local e a deixa no formato que o
// app guarda (JPEG reduzido), igual a uma foto enviada do aparelho.
export async function downloadCommonsPhoto(photo: FoundPhoto): Promise<string> {
  const [page] = await query({ titles: photo.title }, 1280)
  const url = page?.imageinfo?.[0]?.thumburl
  if (!url) throw new Error('Foto não encontrada.')
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return compressPhoto(await res.blob())
}

// A busca do Commons só devolve fotos que tenham todas as palavras. "Barras do Parque Ibirapuera"
// não acha nada; "Parque Ibirapuera São Paulo" acha. Por isso saem do texto sugerido as
// palavras que descrevem o treino e não o lugar.
const WORKOUT_WORDS = new Set(
  'barra barras fixa fixas paralela paralelas calistenia academia academias ao ar livre estacao aparelhos aparelho ginastica street workout treino funcional de do da dos das e no na em'.split(' '),
)
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function searchWords(name: string, city: string) {
  const all = name.split(/[\s,;()\-–]+/).filter(Boolean)
  const kept = all.filter((w) => !WORKOUT_WORDS.has(plain(w)))
  return [...(kept.length ? kept : all), city.trim()].filter(Boolean).join(' ')
}

// Buscas prontas em outros sites, para abrir em outra aba.
export const outsideSearches = (words: string, at: LatLng) => {
  const q = encodeURIComponent(words.trim())
  return [
    { label: 'Google Imagens', url: `https://www.google.com/search?tbm=isch&q=${q}` },
    { label: 'Google Maps', url: `https://www.google.com/maps/search/?api=1&query=${words.trim() ? q : `${at.lat},${at.lng}`}` },
    { label: 'Wikipédia', url: `https://pt.wikipedia.org/w/index.php?search=${q}` },
    { label: 'Wikimedia Commons', url: `https://commons.wikimedia.org/w/index.php?search=${q}&title=Special:MediaSearch&type=image` },
  ]
}
