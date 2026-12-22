import { get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import { decodeBase, osmIdsOf, type BaseFile } from './baseList'
import { completeFromBase, mergePlaces } from './baseMerge'
import { reverseGeocode } from './geo'
import { fallbackName } from './placeName'
import { typeLabel, type Place } from './types'

// Protótipo: os dados ficam só neste aparelho (IndexedDB do navegador).
// Trocar este arquivo por um backend (ex.: Supabase) torna os locais compartilhados.
//
// O app mostra duas coisas juntas: a lista pronta de locais do Brasil, que vem com o app
// (baseList.ts) e não é gravada no aparelho, e os locais do aparelho: os que a pessoa
// cadastrou, os que ela importou pelo mapa e os da lista em que ela mexeu (confirmou,
// fotografou, relatou). Só os do aparelho são gravados.
const KEY = 'otb:places:v1'
// Locais da lista que a pessoa excluiu, para não voltarem na próxima abertura.
const HIDDEN_KEY = 'otb:hidden:v1'

let stored: Place[] = []
let base: Place[] = []
let hidden = new Set<string>()
let places: Place[] = []
let knownOsm = new Set<string>()
let loaded = false
const listeners = new Set<() => void>()

const emit = () => listeners.forEach((l) => l())

const rebuild = () => {
  places = mergePlaces(stored, base, hidden)
}

export async function loadPlaces() {
  stored = (await get<Place[]>(KEY)) ?? []
  hidden = new Set((await get<string[]>(HIDDEN_KEY)) ?? [])
  rebuild()
  if (stored.length) emit() // quem já usa o app vê os próprios locais sem esperar a lista
  try {
    const file = (await import('./data/locais-brasil.json')).default as unknown as BaseFile
    base = decodeBase(file)
    const byOsmId = new Map(base.flatMap((p) => osmIdsOf(p).map((id) => [id, p] as const)))
    const completed = stored.map((p) => {
      const twin = p.osmId ? byOsmId.get(p.osmId) : undefined
      return twin ? completeFromBase(p, twin) : p
    })
    knownOsm = new Set(byOsmId.keys())
    if (completed.some((p, i) => p !== stored[i])) await commit(completed)
    else rebuild()
  } catch {
    // sem a lista (falha ao baixar esta parte do app): segue só com os locais do aparelho
  }
  loaded = true
  emit()
}

async function commit(next: Place[]) {
  stored = next
  rebuild()
  emit()
  await set(KEY, next)
}

export const newId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

export const addPlace = (p: Place) => commit([p, ...stored])

export const addPlaces = (ps: Place[]) => commit([...ps, ...stored])

// Mexer em um local da lista faz dele um local do aparelho, com o mesmo id.
export const updatePlace = (id: string, fn: (p: Place) => Place) => {
  if (stored.some((p) => p.id === id)) return commit(stored.map((p) => (p.id === id ? fn(p) : p)))
  const fromBase = places.find((p) => p.id === id)
  return fromBase ? commit([fn(fromBase), ...stored]) : Promise.resolve()
}

// Só os locais do aparelho.
export const updatePlaces = (fn: (p: Place) => Place) => commit(stored.map(fn))

export const getPlaces = () => places

export const getStoredPlaces = () => stored

// Já está no app (na lista ou no aparelho)? Usado para a busca pelo mapa não repetir locais.
export const hasOsmId = (osmId: string) => knownOsm.has(osmId) || stored.some((p) => p.osmId === osmId)

export async function removePlace(id: string) {
  const place = places.find((p) => p.id === id)
  if (!place) return
  // Se o local também está na lista, anota a exclusão para ele não voltar.
  const inBase = place.osmId ? base.find((p) => osmIdsOf(p).includes(place.osmId!)) : undefined
  if (inBase) {
    hidden = new Set(hidden).add(inBase.osmId!)
    await set(HIDDEN_KEY, [...hidden])
  }
  await commit(stored.filter((p) => p.id !== id))
}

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

// Preenche cidade, bairro e UF dos locais do aparelho que ainda não têm (importados ou
// antigos) e completa o nome dos importados que ficaram só com o tipo. Os da lista já vêm
// completos. Uma consulta por segundo, para respeitar o limite do serviço gratuito.
let backfilling = false
export async function backfillCities() {
  if (backfilling) return
  backfilling = true
  try {
    const todo = (p: Place) => !p.city || needsStreet(p)
    for (const id of stored.filter(todo).map((p) => p.id)) {
      const place = stored.find((p) => p.id === id)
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
