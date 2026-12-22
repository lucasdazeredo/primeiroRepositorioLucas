import { get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import { reverseGeocode } from './geo'
import { fallbackName } from './placeName'
import { typeLabel, type Place } from './types'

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

export const updatePlaces = (fn: (p: Place) => Place) => commit(places.map(fn))

export const getPlaces = () => places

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

// Local importado sem praça nem parque identificável: o nome ganha a rua (ou o bairro).
const needsStreet = (p: Place) => p.source === 'osm' && p.nameFrom === 'generic' && p.address == null

// Preenche cidade, bairro e UF dos locais que ainda não têm (importados ou antigos) e
// completa o nome dos importados que ficaram só com o tipo.
// Uma consulta por segundo, para respeitar o limite do serviço gratuito.
let backfilling = false
export async function backfillCities() {
  if (backfilling) return
  backfilling = true
  try {
    const todo = (p: Place) => !p.city || needsStreet(p)
    for (const id of places.filter(todo).map((p) => p.id)) {
      const place = places.find((p) => p.id === id)
      if (!place || !todo(place)) continue
      try {
        const info = await reverseGeocode(place)
        await updatePlace(id, (p) => {
          let next = p
          if (!p.city && info.city)
            next = {
              ...next,
              city: info.city,
              neighborhood: info.neighborhood ?? undefined,
              state: info.state ?? undefined,
            }
          if (needsStreet(p)) {
            const name = fallbackName(typeLabel(p.type), info.street, info.neighborhood)
            next = { ...next, address: info.address ?? '', name, nameFrom: name === typeLabel(p.type) ? 'generic' : 'street' }
          }
          return next
        })
      } catch {
        break // sem rede ou serviço fora do ar: tenta de novo na próxima abertura
      }
      await new Promise((r) => setTimeout(r, 1100))
    }
  } finally {
    backfilling = false
  }
}
