import { fireEvent, render, screen } from '@testing-library/react'
import { A11Y_DEFAULTS, resetA11yForTests, resetPrefs } from '@/lib/a11y'
import { A11yButton, A11yControls, A11yLayer } from './A11yPanel'
import { readableText, splitSentences, speak, stopSpeech } from './speech'

const html = document.documentElement

beforeEach(() => {
  localStorage.clear()
  resetA11yForTests()
  resetPrefs()
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
})

describe('leitura em voz alta', () => {
  it('divide em frases curtas sem perder texto', () => {
    expect(splitSentences('  Olá.   Tudo bem?  Sim! ')).toEqual(['Olá.', 'Tudo bem?', 'Sim!'])
    const long = `${'palavra '.repeat(80)}fim.`
    const parts = splitSentences(long, 100)
    expect(parts.every((p) => p.length <= 100)).toBe(true)
    expect(parts.join(' ')).toBe(long.trim())
    expect(splitSentences('   ')).toEqual([])
  })

  it('lê o texto visível, sem botões, ícones e o que é só para leitor de tela', () => {
    const div = document.createElement('div')
    div.innerHTML = '<h1>Mercado</h1><button>Favoritar</button><span aria-hidden="true">★</span><p>PETR4 subiu</p><span class="sr-only">(abre em nova aba)</span><svg><text>eixo</text></svg>'
    expect(readableText(div)).toBe('MercadoPETR4 subiu')
  })

  it('fala em pt-BR, frase a frase, e para quando pedido', () => {
    const spoken: { text: string; lang: string }[] = []
    const synth = { speak: vi.fn((u: { text: string; lang: string }) => spoken.push(u)), cancel: vi.fn(), pause: vi.fn(), resume: vi.fn(), getVoices: () => [] }
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
    vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; lang = ''; voice = null; rate = 1; onend = null; onerror = null; constructor(t: string) { this.text = t } })
    speak('Primeira frase. Segunda frase.')
    expect(spoken.map((u) => [u.text, u.lang])).toEqual([['Primeira frase.', 'pt-BR'], ['Segunda frase.', 'pt-BR']])
    stopSpeech()
    expect(synth.cancel).toHaveBeenCalledTimes(2) // antes de começar e ao parar
    vi.unstubAllGlobals()
  })
})

describe('painel de acessibilidade', () => {
  it('cada opção é um interruptor com nome e estado, e vale na hora', () => {
    render(<A11yControls />)
    const contrast = screen.getByRole('switch', { name: 'Alto contraste' })
    expect(contrast).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(contrast)
    expect(contrast).toHaveAttribute('aria-checked', 'true')
    expect(html.getAttribute('data-contrast')).toBe('high')
    fireEvent.click(screen.getByRole('button', { name: /Máximo/ }))
    expect(screen.getByRole('button', { name: /Máximo/ })).toHaveAttribute('aria-pressed', 'true')
    expect(html.getAttribute('data-text')).toBe('150')
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar o padrão' }))
    expect(html.hasAttribute('data-contrast')).toBe(false)
    expect(html.hasAttribute('data-text')).toBe(false)
    expect(screen.getByRole('button', { name: 'Restaurar o padrão' })).toBeDisabled()
  })

  it('sem o tema quando ele já está em outro cartão (Configurações)', () => {
    render(<A11yControls showTheme={false} />)
    expect(screen.queryByRole('group', { name: 'Tema' })).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Tamanho do texto' })).toBeInTheDocument()
  })

  it('o botão abre o painel único; o guia de leitura só aparece ligado', () => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; this.dispatchEvent(new Event('toggle')) }
    const { container } = render(<><A11yButton /><A11yLayer /></>)
    fireEvent.click(screen.getByRole('button', { name: 'Acessibilidade' }))
    expect(screen.getByRole('heading', { name: 'Acessibilidade' })).toBeInTheDocument()
    expect(container.querySelector('.border-amber-500')).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: 'Guia de leitura' }))
    expect(container.querySelector('.border-amber-500')).not.toBeNull()
    expect(A11Y_DEFAULTS.readingGuide).toBe(false)
  })
})
