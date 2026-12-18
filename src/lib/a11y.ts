import { useSyncExternalStore } from 'react'
import { MOTION_EVENT } from './motion'

/**
 * Preferências de acessibilidade do aparelho (localStorage, como o tema: não são dados financeiros).
 * Viram atributos no <html> que o CSS (index.css) usa. public/theme-init.js aplica os mesmos atributos antes do
 * primeiro desenho: mantenha os dois em sincronia (chave, nomes e valores).
 */
export const TEXT_SIZES = [100, 115, 130, 150] as const
export type TextSize = (typeof TEXT_SIZES)[number]

export interface A11yPrefs {
  /** tamanho do texto, em % do padrão (aumenta também os espaços, como o zoom) */
  textSize: TextSize
  contrast: boolean
  reduceMotion: boolean
  underlineLinks: boolean
  textSpacing: boolean
  legibleFont: boolean
  bigCursor: boolean
  strongFocus: boolean
  /** faixa que acompanha o ponteiro para não perder a linha (componente, não CSS) */
  readingGuide: boolean
}

export const A11Y_KEY = 'findash:a11y'
export const A11Y_DEFAULTS: A11yPrefs = {
  textSize: 100, contrast: false, reduceMotion: false, underlineLinks: false, textSpacing: false,
  legibleFont: false, bigCursor: false, strongFocus: false, readingGuide: false,
}

type Flag = Exclude<keyof A11yPrefs, 'textSize'>
const FLAGS = Object.keys(A11Y_DEFAULTS).filter((k) => k !== 'textSize') as Flag[]

/** Atributo no <html> e valor de cada opção ligada (as desligadas removem o atributo). */
const ATTRS: Record<Exclude<Flag, 'readingGuide'>, [string, string]> = {
  contrast: ['data-contrast', 'high'],
  reduceMotion: ['data-motion', 'reduce'],
  underlineLinks: ['data-links', 'underline'],
  textSpacing: ['data-spacing', 'wide'],
  legibleFont: ['data-font', 'legible'],
  bigCursor: ['data-cursor', 'big'],
  strongFocus: ['data-focus', 'strong'],
}

/** Lê e confere o que está salvo (valores desconhecidos voltam ao padrão). */
export function parsePrefs(raw: string | null): A11yPrefs {
  if (!raw) return A11Y_DEFAULTS
  try {
    const data: unknown = JSON.parse(raw)
    if (typeof data !== 'object' || data === null) return A11Y_DEFAULTS
    const d = data as Record<string, unknown>
    const prefs: A11yPrefs = { ...A11Y_DEFAULTS }
    if (TEXT_SIZES.includes(d.textSize as TextSize)) prefs.textSize = d.textSize as TextSize
    for (const f of FLAGS) if (typeof d[f] === 'boolean') prefs[f] = d[f]
    return prefs
  } catch {
    return A11Y_DEFAULTS
  }
}

export function readPrefs(): A11yPrefs {
  try {
    return parsePrefs(localStorage.getItem(A11Y_KEY))
  } catch {
    return A11Y_DEFAULTS
  }
}

/** Aplica no <html>. */
export function applyPrefs(prefs: A11yPrefs, root: HTMLElement = document.documentElement) {
  if (prefs.textSize === 100) root.removeAttribute('data-text')
  else root.setAttribute('data-text', String(prefs.textSize))
  for (const [flag, [attr, value]] of Object.entries(ATTRS) as [Flag, [string, string]][]) {
    if (prefs[flag]) root.setAttribute(attr, value)
    else root.removeAttribute(attr)
  }
}

const listeners = new Set<() => void>()
let current: A11yPrefs | undefined
const getPrefs = () => (current ??= readPrefs())

function store(prefs: A11yPrefs) {
  const motionChanged = getPrefs().reduceMotion !== prefs.reduceMotion
  current = prefs
  try {
    if (isDefault(prefs)) localStorage.removeItem(A11Y_KEY)
    else localStorage.setItem(A11Y_KEY, JSON.stringify(prefs))
  } catch { /* sem armazenamento: vale até recarregar */ }
  applyPrefs(prefs)
  if (motionChanged) window.dispatchEvent(new Event(MOTION_EVENT))
  for (const l of listeners) l()
}

export const isDefault = (prefs: A11yPrefs) => (Object.keys(A11Y_DEFAULTS) as (keyof A11yPrefs)[]).every((k) => prefs[k] === A11Y_DEFAULTS[k])

export function setPref<K extends keyof A11yPrefs>(key: K, value: A11yPrefs[K]) {
  store({ ...getPrefs(), [key]: value })
}

export const resetPrefs = () => store(A11Y_DEFAULTS)

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useA11yPrefs = () => useSyncExternalStore(subscribe, getPrefs, () => A11Y_DEFAULTS)

let started = false
/** Na inicialização: reaplica (caso o theme-init.js não tenha rodado) e acompanha mudanças feitas em outras abas. */
export function initA11y() {
  applyPrefs(getPrefs())
  if (started) return
  started = true
  window.addEventListener('storage', (e) => {
    if (e.key !== A11Y_KEY && e.key !== null) return
    const before = getPrefs().reduceMotion
    current = readPrefs()
    applyPrefs(current)
    if (before !== current.reduceMotion) window.dispatchEvent(new Event(MOTION_EVENT))
    for (const l of listeners) l()
  })
}

/** Só para testes: esquece o que está em memória. */
export function resetA11yForTests() {
  current = undefined
}
