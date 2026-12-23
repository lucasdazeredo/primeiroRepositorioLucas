// Conversa com o servidor do app (worker/index.ts): conta de quem usa e os locais e
// fotos compartilhados. A sessão fica em um cookie que o navegador envia sozinho.
import { useSyncExternalStore } from 'react'
import type { Rules } from '../worker/rules'
import type { Feature, PlaceType } from './types'

export interface Me {
  id: string
  name: string
  email: string
  admin: boolean
}

export interface SharedPlace {
  id: string
  name: string
  address: string
  city: string | null
  neighborhood: string | null
  state: string | null
  type: PlaceType
  lat: number
  lng: number
  features: Feature[]
  notes: string
  status: 'pending' | 'approved' | 'rejected'
  createdAt: number
  author: string
  mine: boolean
}

export interface SharedPhoto {
  id: string
  placeId: string
  status: 'pending' | 'approved'
  mine: boolean
}

export interface SharedData {
  places: SharedPlace[]
  photos: SharedPhoto[]
}

export interface PendingPlace extends SharedPlace {
  authorEmail: string
  photoIds: string[]
}

export interface PendingPhoto {
  id: string
  placeId: string
  placeName: string | null
  author: string
  authorEmail: string
  createdAt: number
}

export type NewPlace = Pick<SharedPlace, 'name' | 'address' | 'type' | 'lat' | 'lng' | 'features' | 'notes'> & {
  city?: string
  neighborhood?: string
  state?: string
  photos: string[]
}

export const photoUrl = (id: string) => `/api/photos/${id}`
export const isSharedPhoto = (src: string) => src.startsWith('/api/photos/')
export const sharedPhotoId = (src: string) => src.slice('/api/photos/'.length)

async function call<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api' + path, {
      method,
      credentials: 'same-origin',
      headers: data === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
  } catch {
    throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.')
  }
  const out = (await res.json().catch(() => null)) as (T & { error?: string }) | null
  if (!res.ok || out == null) throw new Error(out?.error ?? 'O servidor não respondeu como esperado. Tente de novo em instantes.')
  return out
}

// ---------- Sessão ----------

interface Session {
  // false até a primeira resposta do servidor (ou a falha dela).
  ready: boolean
  user: Me | null
  google: boolean
  rules: Rules
  // Envios esperando aprovação (só para administradores).
  pending: number
}

let session: Session = {
  ready: false,
  user: null,
  google: false,
  rules: { requirePhoto: true, requireApproval: true, maxPhotosPerUpload: 6 },
  pending: 0,
}
const listeners = new Set<() => void>()
const setSession = (next: Partial<Session>) => {
  session = { ...session, ...next }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useSession = () => useSyncExternalStore(subscribe, () => session)
export const getSession = () => session

export async function refreshSession() {
  try {
    const me = await call<Pick<Session, 'user' | 'google' | 'rules' | 'pending'>>('/me')
    setSession({ ...me, ready: true })
  } catch {
    setSession({ ready: true }) // sem internet: o app segue funcionando sem conta
  }
}

export async function register(name: string, email: string, password: string) {
  const { user } = await call<{ user: Me }>('/auth/register', 'POST', { name, email, password })
  setSession({ user })
  refreshSession()
}

export async function login(email: string, password: string) {
  const { user } = await call<{ user: Me }>('/auth/login', 'POST', { email, password })
  setSession({ user })
  refreshSession()
}

export async function logout() {
  await call('/auth/logout', 'POST', {})
  setSession({ user: null, pending: 0 })
}

// ---------- Locais e fotos ----------

export const fetchShared = () => call<SharedData>('/places')
export const createPlace = (place: NewPlace) => call<{ id: string; status: 'pending' | 'approved' }>('/places', 'POST', place)
export const uploadPhotos = (placeId: string, photos: string[]) =>
  call<{ status: 'pending' | 'approved' }>('/photos', 'POST', { placeId, photos })
export const deleteSharedPlace = (id: string) => call(`/places/${id}`, 'DELETE')
export const deleteSharedPhoto = (id: string) => call(`/photos/${id}`, 'DELETE')

// ---------- Aprovação ----------

export const fetchPending = () => call<{ places: PendingPlace[]; photos: PendingPhoto[] }>('/admin/pending')
export const review = (kind: 'place' | 'photo', id: string, action: 'approve' | 'reject') =>
  call('/admin/review', 'POST', { kind, id, action })
