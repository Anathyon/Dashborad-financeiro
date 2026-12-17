import { act, renderHook } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { initTheme, readPreference, resetThemeForTests, resolveTheme, setPreference, THEME_COLORS, THEME_KEY, useTheme } from './theme'

/** matchMedia falso com "sistema escuro" controlável e disparo de 'change'. */
function mockSystem(dark: boolean) {
  const listeners = new Set<() => void>()
  const state = { dark }
  window.matchMedia = ((query: string) => ({
    get matches() { return query.includes('dark') && state.dark },
    media: query,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  })) as unknown as typeof window.matchMedia
  return { set(d: boolean) { state.dark = d; for (const l of listeners) l() } }
}

const html = document.documentElement
const meta = () => document.querySelector('meta[name="theme-color"]')

beforeEach(() => {
  localStorage.clear()
  resetThemeForTests()
  html.classList.remove('dark')
  document.head.innerHTML = '<meta name="theme-color" content="#059669">'
  mockSystem(false)
})

describe('resolveTheme / readPreference', () => {
  it('"Do sistema" segue a preferência do aparelho', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })

  it('valor estranho no armazenamento vira "Do sistema"', () => {
    localStorage.setItem(THEME_KEY, 'roxo')
    expect(readPreference()).toBe('system')
    localStorage.setItem(THEME_KEY, 'dark')
    expect(readPreference()).toBe('dark')
  })
})

describe('setPreference', () => {
  it('aplica a classe, a cor da barra e guarda a escolha', () => {
    setPreference('dark')
    expect(html.classList.contains('dark')).toBe(true)
    expect(meta()?.getAttribute('content')).toBe(THEME_COLORS.dark)
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')

    setPreference('light')
    expect(html.classList.contains('dark')).toBe(false)
    expect(meta()?.getAttribute('content')).toBe(THEME_COLORS.light)

    setPreference('system') // "Do sistema" é a ausência da chave
    expect(localStorage.getItem(THEME_KEY)).toBeNull()
  })
})

describe('useTheme + initTheme', () => {
  it('segue o sistema ao vivo quando a escolha é "Do sistema"', () => {
    const system = mockSystem(false)
    initTheme()
    const { result } = renderHook(() => useTheme())
    expect(result.current).toMatchObject({ preference: 'system', theme: 'light' })

    act(() => system.set(true))
    expect(result.current.theme).toBe('dark')
    expect(html.classList.contains('dark')).toBe(true)

    act(() => result.current.setPreference('light')) // escolha explícita ignora o sistema
    expect(result.current).toMatchObject({ preference: 'light', theme: 'light' })
    expect(html.classList.contains('dark')).toBe(false)
  })

  it('acompanha a troca feita em outra aba', () => {
    initTheme()
    const { result } = renderHook(() => useTheme())
    act(() => {
      localStorage.setItem(THEME_KEY, 'dark')
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_KEY, newValue: 'dark' }))
    })
    expect(result.current.preference).toBe('dark')
    expect(html.classList.contains('dark')).toBe(true)
  })
})

describe('public/theme-init.js (roda antes do app, sem módulos)', () => {
  const script = readFileSync(resolve(__dirname, '../../public/theme-init.js'), 'utf8')
  // oxlint-disable-next-line no-new-func -- é exatamente o arquivo servido ao navegador
  const run = () => new Function(script)()

  it.each([
    ['dark', false, true],
    ['light', true, false],
    [null, true, true],
    [null, false, false],
  ])('escolha %s com sistema escuro=%s → escuro=%s, igual ao app', (pref, systemDark, expected) => {
    mockSystem(systemDark)
    if (pref) localStorage.setItem(THEME_KEY, pref)
    run()
    expect(html.classList.contains('dark')).toBe(expected)
    expect(resolveTheme(readPreference(), systemDark) === 'dark').toBe(expected)
    expect(meta()?.getAttribute('content')).toBe(expected ? THEME_COLORS.dark : THEME_COLORS.light)
  })

  it('sem matchMedia não quebra a página', () => {
    // @ts-expect-error simulando navegador sem a API
    window.matchMedia = undefined
    expect(run).not.toThrow()
    expect(html.classList.contains('dark')).toBe(false)
  })
})
