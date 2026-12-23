// Vista da rua dos locais importados, pelas fotos abertas do Mapillary (licença CC BY-SA).
// A foto é tirada da rua, perto do local: pode não mostrar os aparelhos. Por isso ela é
// sempre exibida com a marca "Vista da rua" e nunca entra no lugar das fotos enviadas.
import { getPlaces, getStoredPlaces, updatePlace } from './store'
import type { Place, StreetPhoto } from './types'

// Chave de aplicativo (client token) do Mapillary, definida na publicação.
// Sem ela, o app funciona normalmente e apenas não busca a vista da rua.
const TOKEN: string | undefined = import.meta.env.VITE_MAPILLARY_TOKEN || undefined
const API = 'https://graph.mapillary.com'

export const streetViewEnabled = () => !!TOKEN

export const MAX_METERS = 50 // distância máxima entre a câmera e o local
const MIN_METERS = 4 // perto demais, a foto mostra só o chão ou o carro
const MAX_ANGLE = 40 // a câmera precisa estar apontada para o local
const RECHECK_MS = 30 * 24 * 3600 * 1000 // quem ficou sem foto é consultado de novo depois de 30 dias

interface Point {
  type: string
  coordinates: [number, number] // longitude, latitude
}

export interface MapillaryImage {
  id: string
  captured_at?: number
  compass_angle?: number
  computed_compass_angle?: number
  geometry?: Point
  computed_geometry?: Point
  is_pano?: boolean
  creator?: { username?: string }
  thumb_256_url?: string
  thumb_1024_url?: string
}

// Escolhe a foto que melhor mostra o local: tirada de perto, com a câmera virada para
// ele, de preferência recente. Fotos 360° ficam de fora (a miniatura delas é distorcida).
// Sem nenhuma foto adequada, devolve null: é melhor não mostrar nada do que outro lugar.
export function pickStreetPhoto(
  place: { lat: number; lng: number },
  images: MapillaryImage[],
  now = Date.now(),
): StreetPhoto | null {
  const kLat = 111320
  const kLng = 111320 * Math.cos((place.lat * Math.PI) / 180)
  let best: { score: number; photo: StreetPhoto } | null = null
  for (const im of images) {
    const at = (im.computed_geometry ?? im.geometry)?.coordinates
    const angle = im.computed_compass_angle ?? im.compass_angle
    if (im.is_pano || !at || angle == null || !im.thumb_1024_url) continue
    const dx = (place.lng - at[0]) * kLng
    const dy = (place.lat - at[1]) * kLat
    const distance = Math.hypot(dx, dy)
    if (distance < MIN_METERS || distance > MAX_METERS) continue
    const bearing = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
    const off = Math.abs(((bearing - angle + 540) % 360) - 180)
    if (off > MAX_ANGLE) continue
    const years = im.captured_at ? Math.max(0, (now - im.captured_at) / (365 * 24 * 3600 * 1000)) : 10
    const score = off / MAX_ANGLE + distance / MAX_METERS + years * 0.15
    if (!best || score < best.score)
      best = {
        score,
        photo: {
          id: String(im.id),
          url: im.thumb_1024_url,
          thumb: im.thumb_256_url ?? im.thumb_1024_url,
          author: im.creator?.username ?? '',
          capturedAt: im.captured_at ?? null,
          distance: Math.round(distance),
          fetchedAt: now,
        },
      }
  }
  return best?.photo ?? null
}

const FIELDS =
  'id,captured_at,compass_angle,computed_compass_angle,geometry,computed_geometry,is_pano,creator,thumb_256_url,thumb_1024_url'

async function call<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${API}/${path}?${new URLSearchParams({ ...params, access_token: TOKEN! })}`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as T
}

export async function findStreetPhoto(place: { lat: number; lng: number }): Promise<StreetPhoto | null> {
  const dLat = MAX_METERS / 111320
  const dLng = MAX_METERS / (111320 * Math.cos((place.lat * Math.PI) / 180))
  const bbox = [place.lng - dLng, place.lat - dLat, place.lng + dLng, place.lat + dLat].map((n) => n.toFixed(6)).join(',')
  const { data } = await call<{ data: MapillaryImage[] }>('images', { fields: FIELDS, bbox, limit: '200' })
  return pickStreetPhoto(place, data ?? [])
}

// Só locais importados e que ninguém fotografou ainda.
const wantsStreetPhoto = (p: Place, now: number) =>
  p.source === 'osm' &&
  p.photos.length === 0 &&
  !p.streetPhoto &&
  (p.streetCheckedAt == null || now - p.streetCheckedAt > RECHECK_MS)

// Busca a vista da rua de um local, se ele ainda não tem. Devolve false quando a consulta
// falhou (sem rede, chave recusada ou limite atingido).
async function fetchStreetPhoto(id: string) {
  const place = getPlaces().find((p) => p.id === id)
  if (!place || !wantsStreetPhoto(place, Date.now())) return true
  let photo: StreetPhoto | null
  try {
    photo = await findStreetPhoto(place)
  } catch {
    return false
  }
  await updatePlace(id, (p) => ({ ...p, streetPhoto: photo ?? undefined, streetCheckedAt: Date.now() }))
  return true
}

// Em segundo plano, só os locais do aparelho. Os da lista que vem com o app são milhares:
// a vista da rua de cada um é buscada quando a pessoa abre a página dele.
let filling = false
export async function fillStreetPhotos() {
  if (!TOKEN || filling) return
  filling = true
  try {
    const ids = getStoredPlaces()
      .filter((p) => wantsStreetPhoto(p, Date.now()))
      .map((p) => p.id)
    for (const id of ids) {
      if (!(await fetchStreetPhoto(id))) break // tenta de novo na próxima abertura
      await new Promise((r) => setTimeout(r, 250))
    }
  } finally {
    filling = false
  }
}

const asked = new Set<string>()
export function ensureStreetPhoto(placeId: string) {
  if (!TOKEN || asked.has(placeId)) return
  asked.add(placeId)
  void fetchStreetPhoto(placeId)
}

// Os endereços das imagens do Mapillary podem deixar de valer com o tempo. Quando a
// imagem não carrega, pede o endereço atual; se a foto não existir mais, ela é removida.
const retried = new Set<string>()
export async function refreshStreetPhoto(placeId: string) {
  const photo = getPlaces().find((p) => p.id === placeId)?.streetPhoto
  if (!TOKEN || !photo || retried.has(photo.id)) return
  retried.add(photo.id)
  try {
    const im = await call<MapillaryImage>(photo.id, { fields: 'id,thumb_256_url,thumb_1024_url' })
    if (!im.thumb_1024_url) throw new Error('sem imagem')
    const url = im.thumb_1024_url
    await updatePlace(placeId, (p) =>
      p.streetPhoto?.id === photo.id
        ? { ...p, streetPhoto: { ...p.streetPhoto, url, thumb: im.thumb_256_url ?? url, fetchedAt: Date.now() } }
        : p,
    )
  } catch (e) {
    // Só descarta quando o Mapillary respondeu que a foto não está mais disponível.
    if (e instanceof Error && /HTTP 4(00|04)|sem imagem/.test(e.message))
      await updatePlace(placeId, (p) =>
        p.streetPhoto?.id === photo.id ? { ...p, streetPhoto: undefined, streetCheckedAt: Date.now() } : p,
      )
  }
}

export const streetPhotoLink = (photo: StreetPhoto) => `https://www.mapillary.com/app/?pKey=${photo.id}`

export const streetPhotoYear = (photo: StreetPhoto) =>
  photo.capturedAt ? new Date(photo.capturedAt).getFullYear() : null
