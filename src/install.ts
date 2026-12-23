import { useSyncExternalStore } from 'react'

// Instalação como app. No Android e no computador (Chrome, Edge, Samsung Internet) o
// navegador avisa que o site pode ser instalado e deixa abrir o convite por um botão.
// No iPhone e no iPad não existe esse aviso: a pessoa instala pelo menu Compartilhar,
// então lá o site só pode mostrar o passo a passo.

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type Device = 'ios' | 'android' | 'other'

export interface InstallState {
  /** O site já está aberto como app instalado. */
  installed: boolean
  /** O navegador deixa abrir o convite de instalação por um botão. */
  canPrompt: boolean
  device: Device
}

const ua = navigator.userAgent
// O iPad se apresenta como Mac; a tela de toque é o que o distingue.
const isIos = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
const device: Device = isIos ? 'ios' : /Android/.test(ua) ? 'android' : 'other'

const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

let promptEvent: InstallPromptEvent | null = null
let state: InstallState = { installed: standalone(), canPrompt: false, device }
const listeners = new Set<() => void>()

const set = (patch: Partial<InstallState>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

// O aviso chega logo depois de a página carregar, antes de qualquer tela pedir; por isso
// fica guardado aqui, fora dos componentes.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  promptEvent = e as InstallPromptEvent
  set({ canPrompt: true })
})
window.addEventListener('appinstalled', () => {
  promptEvent = null
  set({ installed: true, canPrompt: false })
})

/** Abre o convite do navegador. Devolve true se a pessoa aceitou instalar. */
export async function promptInstall(): Promise<boolean> {
  const e = promptEvent
  if (!e) return false
  // Cada aviso só pode ser usado uma vez.
  promptEvent = null
  set({ canPrompt: false })
  await e.prompt()
  const { outcome } = await e.userChoice
  return outcome === 'accepted'
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useInstall = () => useSyncExternalStore(subscribe, () => state)
