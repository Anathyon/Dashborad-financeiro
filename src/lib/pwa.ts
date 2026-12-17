import { useSyncExternalStore } from 'react'

/**
 * App instalável (PWA): registro do service worker e o convite de instalação do navegador.
 * O service worker só existe no build de produção (gerado por vite.config.ts a partir de pwa/sw.js).
 */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    // Falhar aqui só tira o modo sem conexão: o app continua funcionando normalmente.
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}

/** Evento "beforeinstallprompt" (Chrome, Edge, Android). Safari e Firefox não têm: lá a instalação é pelo menu. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallPromptEvent | undefined
let installed = false
const listeners = new Set<() => void>()
const notify = () => { for (const l of listeners) l() }

/** Chamado na inicialização, antes do React: o navegador dispara o convite uma vez, logo ao carregar. */
export function captureInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // o app mostra o próprio botão (Configurações), em vez da barra automática
    deferred = e as InstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = undefined
    installed = true
    notify()
  })
}

const isStandalone = () =>
  installed ||
  (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true // Safari no iOS

export type InstallState = 'installed' | 'available' | 'manual'

const getState = (): InstallState => (isStandalone() ? 'installed' : deferred ? 'available' : 'manual')
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Mostra o convite do navegador. Devolve se a pessoa aceitou. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred
  if (!event) return false
  deferred = undefined // o mesmo evento só pode ser usado uma vez
  notify()
  await event.prompt()
  const { outcome } = await event.userChoice
  return outcome === 'accepted'
}

export function useInstallState() {
  return useSyncExternalStore(subscribe, getState, () => 'manual' as const)
}

/** Só para testes. */
export const resetPwaForTests = () => { deferred = undefined; installed = false }
