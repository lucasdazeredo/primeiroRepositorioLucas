import { get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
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
