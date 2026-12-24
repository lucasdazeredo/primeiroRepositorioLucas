// Como os locais e fotos do banco compartilhado entram na lista que o app mostra.
// Este arquivo não depende do navegador nem do armazenamento, para poder ser testado sozinho.
import { isSharedPhoto, photoUrl, type SharedData } from './api'
import { baseId } from './baseList'
import type { Place } from './types'

// O código pelo qual as fotos enviadas ficam ligadas a um local. Para os locais do
// OpenStreetMap ele vem do código de lá, igual em todos os aparelhos.
export const sharedKey = (p: Pick<Place, 'id' | 'osmId'>) => (p.osmId ? baseId(p.osmId) : p.id)

// Antes de gravar no aparelho, tira do local o que pertence ao banco compartilhado.
export function toLocal(p: Place): Place {
  const { pendingPhotos: _, quality: __, ...rest } = p
  return { ...rest, photos: p.photos.filter((src) => !isSharedPhoto(src)) }
}

export function withShared(local: Place[], shared: SharedData): Place[] {
  const photos = new Map<string, string[]>()
  const waiting = new Map<string, number>()
  for (const f of shared.photos) {
    photos.set(f.placeId, [...(photos.get(f.placeId) ?? []), photoUrl(f.id)])
    if (f.status === 'pending') waiting.set(f.placeId, (waiting.get(f.placeId) ?? 0) + 1)
  }
  const quality = new Map((shared.ratings ?? []).map(({ placeId, ...q }) => [placeId, q]))
  const localById = new Map(local.map((p) => [p.id, p]))
  const remote = shared.places
    .filter((p) => p.status !== 'rejected')
    .map((p): Place => {
      // Confirmações e relatos ainda ficam no aparelho; o resto vem do banco.
      const mine = localById.get(p.id)
      return {
        id: p.id,
        name: p.name,
        address: p.address,
        city: p.city ?? undefined,
        neighborhood: p.neighborhood ?? undefined,
        state: p.state ?? undefined,
        type: p.type,
        ...(p.types && p.types.length > 1 ? { types: p.types } : null),
        lat: p.lat,
        lng: p.lng,
        features: p.features,
        notes: p.notes,
        photos: photos.get(p.id) ?? [],
        createdAt: p.createdAt,
        confirmedAt: mine?.confirmedAt ?? p.createdAt,
        confirmations: mine?.confirmations ?? 1,
        reports: mine?.reports ?? [],
        source: 'user',
        shared: true,
        status: p.status,
        mine: p.mine,
        author: p.author,
        ...(p.priceDay != null ? { priceDay: p.priceDay } : null),
        ...(p.priceMonth != null ? { priceMonth: p.priceMonth } : null),
        ...(quality.has(p.id) ? { quality: quality.get(p.id) } : null),
        ...(p.status === 'approved' && waiting.get(p.id) ? { pendingPhotos: waiting.get(p.id) } : null),
      }
    })
  const remoteIds = new Set(remote.map((p) => p.id))
  const rest = local
    // Cópia local de um local compartilhado que saiu do banco: some junto com ele.
    .filter((p) => !remoteIds.has(p.id) && !p.shared)
    .map((p) => {
      const key = sharedKey(p)
      const extra = photos.get(key)
      const q = quality.get(key)
      if (!extra && !q) return p
      return { ...p, ...(extra ? { photos: [...p.photos, ...extra], pendingPhotos: waiting.get(key) } : null), ...(q ? { quality: q } : null) }
    })
  return [...remote, ...rest]
}
