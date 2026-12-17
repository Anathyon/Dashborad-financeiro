import { act, renderHook } from '@testing-library/react'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { captureInstallPrompt, promptInstall, resetPwaForTests, useInstallState } from './pwa'

const PUBLIC = resolve(__dirname, '../../public')

function installEvent(outcome: 'accepted' | 'dismissed') {
  const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
  e.prompt = vi.fn(async () => undefined)
  e.userChoice = Promise.resolve({ outcome })
  return e
}

describe('convite de instalação', () => {
  beforeAll(() => captureInstallPrompt())
  beforeEach(() => resetPwaForTests())

  it('sem convite do navegador, mostra o caminho manual', () => {
    const { result } = renderHook(() => useInstallState())
    expect(result.current).toBe('manual')
  })

  it('guarda o convite, segura a barra automática e usa o evento uma vez só', async () => {
    const { result } = renderHook(() => useInstallState())
    const e = installEvent('dismissed')
    act(() => { window.dispatchEvent(e) })
    expect(e.defaultPrevented).toBe(true)
    expect(result.current).toBe('available')

    let accepted: boolean | undefined
    await act(async () => { accepted = await promptInstall() })
    expect(e.prompt).toHaveBeenCalledOnce()
    expect(accepted).toBe(false)
    expect(result.current).toBe('manual')
    expect(await promptInstall()).toBe(false) // não há mais convite
  })

  it('depois de instalado, avisa que já está instalado', () => {
    const { result } = renderHook(() => useInstallState())
    act(() => { window.dispatchEvent(installEvent('accepted')) })
    act(() => { window.dispatchEvent(new Event('appinstalled')) })
    expect(result.current).toBe('installed')
  })
})

/** Dimensões de um PNG (largura e altura ficam nos bytes 16–23 do cabeçalho IHDR). */
const pngSize = (file: string) => {
  const b = readFileSync(file)
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`
}

describe('manifesto do app', () => {
  const manifest = JSON.parse(readFileSync(resolve(PUBLIC, 'manifest.webmanifest'), 'utf8')) as {
    name: string; short_name: string; start_url: string; display: string; lang: string
    icons: { src: string; sizes: string; type: string; purpose: string }[]
    shortcuts: { url: string }[]
  }

  it('tem o mínimo para o navegador oferecer a instalação', () => {
    expect(manifest).toMatchObject({ short_name: 'FinDash', start_url: '/', display: 'standalone', lang: 'pt-BR' })
    const png = manifest.icons.filter((i) => i.type === 'image/png')
    expect(png.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true)
  })

  it('cada ícone existe e tem o tamanho declarado', () => {
    for (const icon of manifest.icons) {
      const file = resolve(PUBLIC, `.${icon.src}`)
      expect(existsSync(file), icon.src).toBe(true)
      if (icon.type === 'image/png') expect(pngSize(file), icon.src).toBe(icon.sizes)
    }
    expect(pngSize(resolve(PUBLIC, 'icons/apple-touch-icon.png'))).toBe('180x180')
  })

  it('os atalhos apontam para rotas do app', () => {
    const routes = readFileSync(resolve(__dirname, '../App.tsx'), 'utf8')
    for (const s of manifest.shortcuts) expect(routes).toContain(`'${s.url.slice(1)}'`)
  })
})
