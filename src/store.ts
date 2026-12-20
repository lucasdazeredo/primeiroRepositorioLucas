import { get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import { reverseGeocode } from './geo'
import type { Place } from './types'

// Protótipo: os dados ficam só neste aparelho (IndexedDB do navegador).
// Trocar este arquivo por um backend (ex.: Supabase) torna os locais compartilhados.
const KEY = 'otb:places:v1'

let places: Place[] = []
let loaded = false
const listeners = new Set<() => void>()

const emit = () => listeners.forEach((l) => l())

export async function loadPlaces() {
  places = (await get<Place[]>(KEY)) ?? []
  loaded = true
  emit()
}

async function commit(next: Place[]) {
  places = next
  emit()
  await set(KEY, next)
}

export const newId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

export const addPlace = (p: Place) => commit([p, ...places])

export const addPlaces = (ps: Place[]) => commit([...ps, ...places])

export const updatePlace = (id: string, fn: (p: Place) => Place) =>
  commit(places.map((p) => (p.id === id ? fn(p) : p)))

export const removePlace = (id: string) => commit(places.filter((p) => p.id !== id))

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function usePlaces() {
  return useSyncExternalStore(subscribe, () => places)
}

export function useLoaded() {
  return useSyncExternalStore(subscribe, () => loaded)
}

// Preenche cidade, bairro e UF dos locais que ainda não têm (importados ou antigos).
// Uma consulta por segundo, para respeitar o limite do serviço gratuito.
let backfilling = false
export async function backfillCities() {
  if (backfilling) return
  backfilling = true
  try {
    for (const id of places.filter((p) => !p.city).map((p) => p.id)) {
      const place = places.find((p) => p.id === id)
      if (!place || place.city) continue
      try {
        const info = await reverseGeocode(place)
        if (info.city) {
          await updatePlace(id, (p) => ({
            ...p,
            city: info.city!,
            neighborhood: info.neighborhood ?? undefined,
            state: info.state ?? undefined,
          }))
        }
      } catch {
        break // sem rede ou serviço fora do ar: tenta de novo na próxima abertura
      }
      await new Promise((r) => setTimeout(r, 1100))
    }
  } finally {
    backfilling = false
  }
}
