import { act, renderHook } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { A11Y_DEFAULTS, A11Y_KEY, applyPrefs, initA11y, parsePrefs, readPrefs, resetA11yForTests, resetPrefs, setPref, useA11yPrefs, type A11yPrefs } from './a11y'
import { MOTION_EVENT, prefersReducedMotion } from './motion'

const html = document.documentElement
const ATTRS = ['data-text', 'data-contrast', 'data-motion', 'data-links', 'data-spacing', 'data-font', 'data-cursor', 'data-focus']
const attrs = () => Object.fromEntries(ATTRS.filter((a) => html.hasAttribute(a)).map((a) => [a, html.getAttribute(a)]))

beforeEach(() => {
  localStorage.clear()
  resetA11yForTests()
  for (const a of ATTRS) html.removeAttribute(a)
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
})

const ALL_ON: A11yPrefs = { textSize: 130, contrast: true, reduceMotion: true, underlineLinks: true, textSpacing: true, legibleFont: true, bigCursor: true, strongFocus: true, readingGuide: true }
const ALL_ATTRS = {
  'data-text': '130', 'data-contrast': 'high', 'data-motion': 'reduce', 'data-links': 'underline', 'data-spacing': 'wide',
  'data-font': 'legible', 'data-cursor': 'big', 'data-focus': 'strong',
}

describe('preferências de acessibilidade', () => {
  it('lê só valores conhecidos; o resto volta ao padrão', () => {
    expect(parsePrefs(null)).toEqual(A11Y_DEFAULTS)
    expect(parsePrefs('{quebrado')).toEqual(A11Y_DEFAULTS)
    expect(parsePrefs('"texto"')).toEqual(A11Y_DEFAULTS)
    expect(parsePrefs(JSON.stringify({ textSize: 999, contrast: 'sim', bigCursor: true, extra: 1 }))).toEqual({ ...A11Y_DEFAULTS, bigCursor: true })
    expect(parsePrefs(JSON.stringify(ALL_ON))).toEqual(ALL_ON)
  })

  it('aplica e remove os atributos do <html> (o guia de leitura não usa CSS)', () => {
    applyPrefs(ALL_ON)
    expect(attrs()).toEqual(ALL_ATTRS)
    applyPrefs(A11Y_DEFAULTS)
    expect(attrs()).toEqual({})
  })

  it('cada mudança vale na hora, fica salva e avisa quem acompanha o movimento', () => {
    const { result } = renderHook(() => useA11yPrefs())
    const onMotion = vi.fn()
    window.addEventListener(MOTION_EVENT, onMotion)
    act(() => setPref('contrast', true))
    expect(result.current.contrast).toBe(true)
    expect(html.getAttribute('data-contrast')).toBe('high')
    expect(onMotion).not.toHaveBeenCalled()
    act(() => setPref('reduceMotion', true))
    expect(onMotion).toHaveBeenCalledTimes(1)
    expect(prefersReducedMotion()).toBe(true)
    expect(JSON.parse(localStorage.getItem(A11Y_KEY)!)).toMatchObject({ contrast: true, reduceMotion: true })
    act(() => resetPrefs())
    expect(localStorage.getItem(A11Y_KEY)).toBeNull() // o padrão não ocupa espaço
    expect(attrs()).toEqual({})
    expect(result.current).toEqual(A11Y_DEFAULTS)
    window.removeEventListener(MOTION_EVENT, onMotion)
  })

  it('acompanha a mudança feita em outra aba', () => {
    initA11y()
    const { result } = renderHook(() => useA11yPrefs())
    localStorage.setItem(A11Y_KEY, JSON.stringify({ ...A11Y_DEFAULTS, textSize: 150 }))
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: A11Y_KEY })) })
    expect(result.current.textSize).toBe(150)
    expect(html.getAttribute('data-text')).toBe('150')
    expect(readPrefs().textSize).toBe(150)
  })
})

describe('public/theme-init.js aplica as mesmas preferências antes do app', () => {
  const script = readFileSync(resolve(__dirname, '../../public/theme-init.js'), 'utf8')
  // oxlint-disable-next-line no-new-func -- é exatamente o arquivo servido ao navegador
  const run = () => new Function(script)()

  it('mesmos atributos que o app aplicaria', () => {
    localStorage.setItem(A11Y_KEY, JSON.stringify(ALL_ON))
    run()
    expect(attrs()).toEqual(ALL_ATTRS)
  })

  it('valores estranhos são ignorados e não quebram a página', () => {
    localStorage.setItem(A11Y_KEY, JSON.stringify({ textSize: '130"><script>', contrast: 'true', bigCursor: 1 }))
    expect(run).not.toThrow()
    expect(attrs()).toEqual({})
    localStorage.setItem(A11Y_KEY, '{quebrado')
    expect(run).not.toThrow()
  })
})
