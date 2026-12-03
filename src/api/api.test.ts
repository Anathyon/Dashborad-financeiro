import { setIdTokenGetter } from '@/lib/authToken'
import { fetchQuote } from './brapi'
import { fetchSgsLatest } from './bcb'
import { fetchRates } from './currency'
import { fetchNews, NEWS_SOURCES } from './news'

const json = (body: unknown, ok = true, status = 200) => vi.fn(async () => ({ ok, status, json: async () => body }) as Response)
afterEach(() => { vi.unstubAllGlobals() })

describe('brapi (via proxy)', () => {
  afterEach(() => setIdTokenGetter(null))
  it('chama o proxy com o ID token do Firebase e nunca usa a brapi direto', async () => {
    setIdTokenGetter(async () => 'ID_TOKEN')
    const f = json({ symbol: 'PETR4', name: 'Petrobras', price: 41.2, changePct: -1.3 })
    vi.stubGlobal('fetch', f)
    const q = await fetchQuote(' petr4 ')
    expect(q.price).toBe(41.2)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/quote?ticker=PETR4')
    expect(init.headers).toEqual({ Authorization: 'Bearer ID_TOKEN' })
  })
  it('codifica o ticker na URL', async () => {
    setIdTokenGetter(async () => 't')
    const f = json({})
    vi.stubGlobal('fetch', f)
    await fetchQuote('a/b?c')
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('/api/quote?ticker=A%2FB%3FC')
  })
  it('sem login falha com 401 sem tocar na rede', async () => {
    const f = json({})
    vi.stubGlobal('fetch', f)
    await expect(fetchQuote('PETR4')).rejects.toMatchObject({ status: 401 })
    expect(f).not.toHaveBeenCalled()
  })
})

describe('bcb', () => {
  it('converte a série SGS', async () => {
    vi.stubGlobal('fetch', json([{ data: '02/12/2026', valor: '13.65' }]))
    await expect(fetchSgsLatest(4389)).resolves.toEqual({ value: 13.65, date: '02/12/2026' })
  })
  it('série vazia vira erro', async () => {
    vi.stubGlobal('fetch', json([]))
    await expect(fetchSgsLatest(432)).rejects.toThrow()
  })
})

describe('currency', () => {
  it('mapeia cotações', async () => {
    vi.stubGlobal('fetch', json({ USDBRL: { code: 'USD', name: 'Dólar Americano/Real Brasileiro', bid: '5.64', pctChange: '0.99' } }))
    await expect(fetchRates(['USD-BRL'])).resolves.toEqual([{ code: 'USD', name: 'Dólar Americano', bid: 5.64, changePct: 0.99 }])
  })
})

describe('news', () => {
  it('limpa HTML, interpreta data UTC e descarta feed com erro', async () => {
    vi.stubGlobal('fetch', json({ status: 'ok', items: [{ title: 'T', link: 'https://x', pubDate: '2026-12-03 10:00:00', description: '<p>Olá <b>mundo</b></p>', thumbnail: '' }] }))
    const [n] = await fetchNews(NEWS_SOURCES[0])
    expect(n.summary).toBe('Olá mundo')
    expect(n.publishedAt.toISOString()).toBe('2026-12-03T10:00:00.000Z')
    expect(n.image).toBeUndefined()

    vi.stubGlobal('fetch', json({ status: 'ok', items: [
      { title: 'xss', link: 'javascript:alert(1)', pubDate: '2026-12-03 10:00:00' },
      { title: 'ok', link: 'https://ok.com/a', pubDate: '2026-12-03 10:00:00', thumbnail: 'javascript:alert(2)' },
    ] }))
    const safe = await fetchNews(NEWS_SOURCES[0])
    expect(safe.map((x) => x.title)).toEqual(['ok'])
    expect(safe[0].image).toBeUndefined()

    vi.stubGlobal('fetch', json({ status: 'error' }))
    await expect(fetchNews(NEWS_SOURCES[0])).rejects.toThrow()
  })
})
