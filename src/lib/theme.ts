import { useSyncExternalStore } from 'react'

/**
 * Tema da interface. A escolha fica no localStorage do aparelho (não é dado financeiro, então não vai
 * para o Firestore). public/theme-init.js aplica a mesma regra antes do primeiro desenho, para a tela
 * não piscar branca no modo escuro: mantenha os dois em sincronia (chave, valores e cores).
 */
export type ThemePreference = 'light' | 'dark' | 'system'
export type Theme = 'light' | 'dark'

export const THEME_KEY = 'findash:theme'
export const THEME_LABELS: Record<ThemePreference, string> = { light: 'Claro', dark: 'Escuro', system: 'Do sistema' }
/** Cor da barra do navegador no celular (meta theme-color), por tema. */
export const THEME_COLORS: Record<Theme, string> = { light: '#059669', dark: '#111a2e' }

const DARK_QUERY = '(prefers-color-scheme: dark)'
const listeners = new Set<() => void>()
/** Escolha em memória (lida do localStorage na primeira consulta). */
let current: ThemePreference | undefined

const isPreference = (v: unknown): v is ThemePreference => v === 'light' || v === 'dark' || v === 'system'

export function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return isPreference(v) ? v : 'system'
  } catch {
    return 'system' // localStorage bloqueado (modo privado restrito, política do navegador)
  }
}

const systemPrefersDark = () => typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches

export const resolveTheme = (pref: ThemePreference, prefersDark: boolean): Theme =>
  pref === 'system' ? (prefersDark ? 'dark' : 'light') : pref

/** Aplica o tema no <html> (classe .dark) e na cor da barra do navegador. */
export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme])
}

const notify = () => { for (const l of listeners) l() }

export function setPreference(pref: ThemePreference) {
  try {
    if (pref === 'system') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, pref)
  } catch { /* sem armazenamento: o tema vale só até recarregar */ }
  current = pref
  applyTheme(resolveTheme(pref, systemPrefersDark()))
  notify()
}

const getPreference = () => (current ??= readPreference())
const getTheme = () => resolveTheme(getPreference(), systemPrefersDark())

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

let started = false
/**
 * Chamado uma vez na inicialização: reaplica o tema (caso o theme-init.js não tenha rodado) e passa a
 * seguir o sistema, quando a escolha é "Do sistema", e as mudanças feitas em outras abas.
 */
export function initTheme() {
  applyTheme(getTheme())
  if (started) return
  started = true
  const refresh = () => {
    applyTheme(getTheme())
    notify()
  }
  if (typeof window.matchMedia === 'function') window.matchMedia(DARK_QUERY).addEventListener('change', refresh)
  window.addEventListener('storage', (e) => {
    if (e.key !== THEME_KEY && e.key !== null) return
    current = readPreference()
    refresh()
  })
}

/** Escolha do usuário, tema efetivo (resolvendo "Do sistema") e o setter. */
export function useTheme() {
  const preference = useSyncExternalStore(subscribe, getPreference, () => 'system' as const)
  const theme = useSyncExternalStore(subscribe, getTheme, () => 'light' as const)
  return { preference, theme, setPreference }
}

/** Só para testes: esquece o valor em memória (o localStorage é a fonte). */
export const resetThemeForTests = () => { current = undefined }
