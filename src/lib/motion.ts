import { useSyncExternalStore } from 'react'

/**
 * Menos movimento: vale a preferência do sistema ("reduzir movimento") ou a do próprio FinDash (painel de
 * acessibilidade, que marca `data-motion="reduce"` no <html>). O CSS segue as mesmas duas fontes; este hook
 * serve ao que o CSS não alcança (animações dos gráficos, rolagem suave, contadores).
 */
export const MOTION_EVENT = 'findash:motion'

const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null)

export function prefersReducedMotion(): boolean {
  if (typeof document === 'undefined') return false
  return document.documentElement.dataset.motion === 'reduce' || media()?.matches === true
}

function subscribe(onChange: () => void) {
  const mq = media()
  mq?.addEventListener('change', onChange)
  window.addEventListener(MOTION_EVENT, onChange)
  return () => {
    mq?.removeEventListener('change', onChange)
    window.removeEventListener(MOTION_EVENT, onChange)
  }
}

export const useReducedMotion = () => useSyncExternalStore(subscribe, prefersReducedMotion, () => false)

/** 'smooth' só quando o movimento é bem-vindo. */
export const scrollBehavior = (): ScrollBehavior => (prefersReducedMotion() ? 'auto' : 'smooth')
