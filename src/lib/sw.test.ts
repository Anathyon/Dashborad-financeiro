// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** Executa pwa/sw.js num ambiente de service worker simulado (caches em memória e fetch controlado). */
const ORIGIN = 'https://prumo.exemplo'
const source = readFileSync(resolve(__dirname, '../../pwa/sw.js'), 'utf8')

const key = (r: string | { url: string }) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).href

function response(body: string, init: { status?: number; type?: string; contentType?: string } = {}) {
  const res = new Response(body, { status: init.status ?? 200, headers: { 'content-type': init.contentType ?? 'text/plain' } })
  Object.defineProperty(res, 'type', { value: init.type ?? 'basic' })
  return res
}

function setup() {
  const stores = new Map<string, Map<string, Response>>()
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>()
    stores.set(name, store)
    return {
      match: async (r: string | { url: string }) => store.get(key(r))?.clone(),
      put: async (r: string | { url: string }, res: Response) => { store.set(key(r), res) },
      addAll: async (urls: string[]) => { for (const u of urls) store.set(key(u), response(`precache ${u}`)) },
    }
  }
  const caches = { open, keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) }
  const handlers: Record<string, (e: unknown) => void> = {}
  const claim = vi.fn(async () => undefined)
  const windows: { url: string; focus: ReturnType<typeof vi.fn>; navigate: ReturnType<typeof vi.fn> }[] = []
  const openWindow = vi.fn(async () => undefined)
  const clients = { claim, openWindow, matchAll: async () => windows }
  const self = { location: { origin: ORIGIN }, clients, addEventListener: (t: string, h: (e: unknown) => void) => { handlers[t] = h } }
  const fetch = vi.fn<(r: unknown) => Promise<Response>>()
  // oxlint-disable-next-line no-new-func -- é o arquivo do service worker, rodado como o navegador rodaria
  new Function('self', 'caches', 'fetch', source)(self, caches, fetch)

  const lifecycle = async (type: 'install' | 'activate') => {
    let done: Promise<unknown> = Promise.resolve()
    handlers[type]!({ waitUntil: (p: Promise<unknown>) => { done = p } })
    await done
  }
  const request = (path: string, init: { method?: string; mode?: string; destination?: string } = {}) => {
    let result: Promise<Response> | undefined
    const background: Promise<unknown>[] = []
    handlers.fetch!({
      request: { url: new URL(path, ORIGIN).href, method: init.method ?? 'GET', mode: init.mode ?? 'cors', destination: init.destination ?? '' },
      respondWith: (p: Promise<Response>) => { result = p },
      waitUntil: (p: Promise<unknown>) => { background.push(p) },
    })
    return { result, settled: () => Promise.all(background) }
  }
  const cached = (path: string) => [...stores.values()].find((s) => s.has(key(path)))?.get(key(path))
  const clickNotification = async (data?: { url: string }) => {
    let done: Promise<unknown> = Promise.resolve()
    const close = vi.fn()
    handlers.notificationclick!({ notification: { close, data }, waitUntil: (p: Promise<unknown>) => { done = p } })
    await done
    return close
  }
  const addWindow = (url: string) => {
    const w = { url, focus: vi.fn(async () => w), navigate: vi.fn(async () => w) }
    windows.push(w)
    return w
  }
  return { stores, fetch, claim, lifecycle, request, cached, clickNotification, addWindow, openWindow }
}

describe('service worker (pwa/sw.js)', () => {
  it('instala guardando o app e, ao ativar, apaga só as versões antigas dele', async () => {
    const sw = setup()
    sw.stores.set('prumo-antiga', new Map()) // versão anterior do app
    sw.stores.set('findash-antiga', new Map()) // de quando o app se chamava FinDash
    sw.stores.set('outra-biblioteca', new Map()) // cache que não é nosso
    await sw.lifecycle('install')
    expect(sw.cached('/')).toBeDefined()
    expect(sw.cached('/manifest.webmanifest')).toBeDefined()
    await sw.lifecycle('activate')
    expect([...sw.stores.keys()].sort()).toEqual(['outra-biblioteca', 'prumo-__VERSION__'])
    expect(sw.claim).toHaveBeenCalled()
  })

  it('não toca em POST, outros domínios nem /api', () => {
    const sw = setup()
    expect(sw.request('/transacoes', { method: 'POST' }).result).toBeUndefined()
    expect(sw.request('https://firestore.googleapis.com/v1/x').result).toBeUndefined()
    expect(sw.request('/api/quote?ticker=PETR4').result).toBeUndefined()
    expect(sw.fetch).not.toHaveBeenCalled()
  })

  it('página: rede primeiro (guardando o index.html) e a cópia guardada quando está sem conexão', async () => {
    const sw = setup()
    sw.fetch.mockResolvedValueOnce(response('<html>nova</html>', { contentType: 'text/html' }))
    const online = await sw.request('/investimentos?aba=ir', { mode: 'navigate' }).result!
    expect(await online.text()).toBe('<html>nova</html>')
    expect(await sw.cached('/')!.clone().text()).toBe('<html>nova</html>') // toda rota é o mesmo index.html

    sw.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const offline = await sw.request('/transacoes', { mode: 'navigate' }).result!
    expect(await offline.text()).toBe('<html>nova</html>')
  })

  it('páginas do Firebase (/__/) e iframes nunca passam pelo service worker nem substituem a cópia do app', async () => {
    const sw = setup()
    expect(sw.request('/__/auth/handler?apiKey=x', { mode: 'navigate', destination: 'document' }).result).toBeUndefined()
    expect(sw.request('/__/auth/iframe', { mode: 'navigate', destination: 'iframe' }).result).toBeUndefined()
    expect(sw.request('/__/firebase/init.json').result).toBeUndefined()
    expect(sw.request('/qualquer', { mode: 'navigate', destination: 'iframe' }).result).toBeUndefined()
    expect(sw.fetch).not.toHaveBeenCalled()
  })

  it('página: erro do servidor não substitui a cópia boa; sem cópia e sem rede, o erro segue', async () => {
    const sw = setup()
    sw.fetch.mockResolvedValueOnce(response('<html>ok</html>', { contentType: 'text/html' }))
    await sw.request('/', { mode: 'navigate' }).result
    sw.fetch.mockResolvedValueOnce(response('falhou', { status: 500, contentType: 'text/html' }))
    expect((await sw.request('/', { mode: 'navigate' }).result!).status).toBe(500)
    expect(await sw.cached('/')!.clone().text()).toBe('<html>ok</html>')

    const empty = setup()
    empty.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(empty.request('/', { mode: 'navigate' }).result).rejects.toThrow('Failed to fetch')
  })

  it('/assets: do cache; só busca na rede o que falta', async () => {
    const sw = setup()
    sw.fetch.mockResolvedValue(response('js'))
    await sw.request('/assets/app-abc.js').result
    await sw.request('/assets/app-abc.js').result
    expect(sw.fetch).toHaveBeenCalledTimes(1)
  })

  it('demais arquivos: responde do cache e atualiza em segundo plano', async () => {
    const sw = setup()
    sw.fetch.mockResolvedValue(response('ícone v1'))
    expect(await (await sw.request('/icons/icon-192.png').result!).text()).toBe('ícone v1')
    sw.fetch.mockResolvedValue(response('ícone v2'))
    const second = sw.request('/icons/icon-192.png')
    expect(await (await second.result!).text()).toBe('ícone v1') // na hora, a cópia guardada
    await second.settled()
    expect(await sw.cached('/icons/icon-192.png')!.clone().text()).toBe('ícone v2') // e já atualizada
  })

  it('clique no lembrete: foca a aba aberta do app (indo para a página) ou abre uma nova', async () => {
    const sw = setup()
    expect(await sw.clickNotification({ url: '/' })).toHaveBeenCalled() // fecha a notificação
    expect(sw.openWindow).toHaveBeenCalledWith(`${ORIGIN}/`)

    const tab = sw.addWindow(`${ORIGIN}/transacoes`)
    await sw.clickNotification({ url: '/' })
    expect(tab.focus).toHaveBeenCalled()
    expect(tab.navigate).toHaveBeenCalledWith(`${ORIGIN}/`)
    expect(sw.openWindow).toHaveBeenCalledTimes(1)
  })
})
