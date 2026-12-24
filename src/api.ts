// Conversa com o servidor do app (worker/index.ts): conta de quem usa e os locais e
// fotos compartilhados. A sessão fica em um cookie que o navegador envia sozinho.
import { useSyncExternalStore } from 'react'
import type { Rules } from '../worker/rules'
import type { Feature, PlaceType, Quality, Scores } from './types'

export interface Me {
  id: string
  name: string
  email: string
  admin: boolean
  // O e-mail foi confirmado pelo link enviado a ele (ou pelo Google).
  verified: boolean
  // Precisa confirmar o e-mail antes de enviar locais e fotos.
  mustConfirm?: boolean
}

export interface SharedPlace {
  id: string
  name: string
  address: string
  city: string | null
  neighborhood: string | null
  state: string | null
  type: PlaceType
  // Todos os tipos do local; o primeiro é igual a `type`. Falta em respostas guardadas por versões antigas.
  types?: PlaceType[]
  lat: number
  lng: number
  features: Feature[]
  notes: string
  // Só em academia paga, em centavos.
  priceDay: number | null
  priceMonth: number | null
  status: 'pending' | 'approved' | 'rejected'
  createdAt: number
  author: string
  mine: boolean
}

// Autor e licença de uma foto de licença livre que o administrador buscou no Wikimedia Commons.
export interface PhotoCredit {
  author: string
  license: string
  licenseUrl: string
  // Página da foto no Wikimedia Commons.
  source: string
}

export interface SharedPhoto {
  id: string
  placeId: string
  status: 'pending' | 'approved'
  mine: boolean
  credit?: PhotoCredit
}

export interface SharedRating extends Quality {
  placeId: string
}

export interface SharedData {
  places: SharedPlace[]
  photos: SharedPhoto[]
  // Falta na resposta guardada por uma versão antiga do app.
  ratings?: SharedRating[]
}

export interface PendingPlace extends SharedPlace {
  authorEmail: string
  // A avaliação que quem enviou deu ao local.
  scores: Scores | null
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

export type NewPlace = Pick<SharedPlace, 'name' | 'address' | 'type' | 'types' | 'lat' | 'lng' | 'features' | 'notes'> & {
  city?: string
  neighborhood?: string
  state?: string
  photos: string[]
  priceDay?: number | null
  priceMonth?: number | null
  scores?: Scores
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
  // O app envia e-mails: liga a confirmação de e-mail e o "esqueci minha senha".
  mail: boolean
  rules: Rules
  // Envios esperando aprovação (só para administradores).
  pending: number
}

let session: Session = {
  ready: false,
  user: null,
  google: false,
  mail: false,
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
    const me = await call<Pick<Session, 'user' | 'google' | 'mail' | 'rules' | 'pending'>>('/me')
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

export const confirmEmail = (token: string) => call('/auth/verify', 'POST', { token })
export const resendConfirmation = () => call('/auth/verify/resend', 'POST', {})
export const forgotPassword = (email: string) => call('/auth/forgot', 'POST', { email })

export async function resetPassword(token: string, password: string) {
  const { user } = await call<{ user: Me }>('/auth/reset', 'POST', { token, password })
  setSession({ user })
  refreshSession()
}

export const sendContactMessage = (name: string, email: string, message: string) =>
  call('/contact', 'POST', { name, email, message })

export async function logout() {
  await call('/auth/logout', 'POST', {})
  setSession({ user: null, pending: 0 })
}

// ---------- Locais e fotos ----------

export const fetchShared = () => call<SharedData>('/places')
export const createPlace = (place: NewPlace) => call<{ id: string; status: 'pending' | 'approved' }>('/places', 'POST', place)
// credits, quando vem, tem um crédito por foto, na mesma ordem (só o administrador pode enviar).
export const uploadPhotos = (placeId: string, photos: string[], credits?: PhotoCredit[]) =>
  call<{ status: 'pending' | 'approved' }>('/photos', 'POST', { placeId, photos, ...(credits ? { credits } : null) })
export const ratePlace = (placeId: string, scores: Scores) => call('/ratings', 'POST', { placeId, scores })
export const deleteSharedPlace = (id: string) => call(`/places/${id}`, 'DELETE')
export const deleteSharedPhoto = (id: string) => call(`/photos/${id}`, 'DELETE')

// ---------- Aprovação ----------

export const fetchPending = () => call<{ places: PendingPlace[]; photos: PendingPhoto[] }>('/admin/pending')
// O motivo (opcional) vai no e-mail para quem enviou o local recusado.
export const review = (kind: 'place' | 'photo', id: string, action: 'approve' | 'reject', reason?: string) =>
  call('/admin/review', 'POST', { kind, id, action, reason })

// ---------- Painel administrativo ----------

export interface AdminUser {
  id: string
  name: string
  email: string
  admin: boolean
  verified: boolean
  // Conta suspensa: não entra no app.
  blocked: boolean
  google: boolean
  createdAt: number
  lastLoginAt: number | null
  places: number
  photos: number
  // A conta de quem está olhando o painel.
  me: boolean
  // A conta mais antiga, do dono do site: só ela mesma pode ser alterada.
  owner: boolean
}

export interface AdminPlace extends SharedPlace {
  authorId: string
  authorEmail: string
  photos: { id: string; status: 'pending' | 'approved'; credit?: PhotoCredit }[]
  // Quantas pessoas avaliaram a qualidade do local.
  ratings: number
}

export type PlaceEdit = Omit<NewPlace, 'photos' | 'scores'> & { status: SharedPlace['status'] }

export const fetchAdminUsers = () => call<{ users: AdminUser[] }>('/admin/users')
export const updateAdminUser = (id: string, changes: Partial<Pick<AdminUser, 'name' | 'admin' | 'blocked' | 'verified'>>) =>
  call(`/admin/users/${id}`, 'PATCH', changes)
// Com keepPlaces, os locais e fotos da pessoa continuam no mapa, em nome de quem excluiu a conta.
export const deleteAdminUser = (id: string, keepPlaces: boolean) => call(`/admin/users/${id}?keep=${keepPlaces ? 1 : 0}`, 'DELETE')
export const fetchAdminPlaces = () => call<{ places: AdminPlace[] }>('/admin/places')
export const updateAdminPlace = (id: string, place: PlaceEdit) => call(`/admin/places/${id}`, 'PATCH', place)
