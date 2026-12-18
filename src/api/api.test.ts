import { setIdTokenGetter } from '@/lib/authToken'
import { closingDates, fetchIndexHistory, fetchQuote, historyRange, quoteApiBase } from './brapi'
import { fetchSgsLatest, fetchSgsRange } from './bcb'
import { fetchCryptoQuote, fetchRates } from './currency'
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
  it('envia o token do App Check quando ele está ligado', async () => {
    setIdTokenGetter(async () => 'ID_TOKEN')
    const { initAppCheck, resetAppCheckForTests } = await import('@/lib/appCheck')
    const mod = { initializeAppCheck: () => ({}), ReCaptchaEnterpriseProvider: function provider() {}, getToken: async () => ({ token: 'AC' }) }
    await initAppCheck({} as never, { VITE_APPCHECK_SITE_KEY: 'k' }, async () => mod as never)
    try {
      const f = json({ symbol: 'PETR4', name: 'P', price: 1, changePct: 0 })
      vi.stubGlobal('fetch', f)
      await fetchQuote('PETR4')
      await fetchIndexHistory('IBOV', '3mo', '2026-12-16')
      for (const call of f.mock.calls as unknown as [string, RequestInit][]) {
        expect(call[1].headers).toEqual({ Authorization: 'Bearer ID_TOKEN', 'X-Firebase-AppCheck': 'AC' })
      }
    } finally {
      resetAppCheckForTests()
    }
  })
  it('codifica o ticker na URL', async () => {
    setIdTokenGetter(async () => 't')
    const f = json({})
    vi.stubGlobal('fetch', f)
    await fetchQuote('a/b?c')
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('/api/quote?ticker=A%2FB%3FC')
  })
  it('traduz o 400 do proxy (código fora do formato da B3) para um erro de código inválido', async () => {
    setIdTokenGetter(async () => 't')
    vi.stubGlobal('fetch', json({ error: 'invalid_ticker' }, false, 400))
    await expect(fetchQuote('XX')).rejects.toMatchObject({ kind: 'symbol' })
  })
  it('sem login falha com 401 sem tocar na rede', async () => {
    const f = json({})
    vi.stubGlobal('fetch', f)
    await expect(fetchQuote('PETR4')).rejects.toMatchObject({ status: 401 })
    expect(f).not.toHaveBeenCalled()
  })
})

describe('endereço do proxy (VITE_QUOTE_API_URL)', () => {
  it('vazio ou fora do formato: o próprio site', () => {
    for (const bad of [undefined, '', 'http://app.vercel.app', 'https://app.vercel.app/api', 'javascript:alert(1)', 'https://a b.com', '//app.vercel.app']) {
      expect(quoteApiBase(bad)).toBe('')
    }
  })
  it('endereço https sem caminho (a barra final é tirada)', () => {
    expect(quoteApiBase(' https://dashborad-financeiro.vercel.app/ ')).toBe('https://dashborad-financeiro.vercel.app')
    expect(quoteApiBase('https://api.exemplo.com.br:8443')).toBe('https://api.exemplo.com.br:8443')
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

describe('bcb: série por intervalo', () => {
  it('converte datas, descarta valores inválidos e ordena', async () => {
    const f = json([{ data: '05/01/2026', valor: '0.05' }, { data: '02/01/2026', valor: '0.04' }, { data: 'x', valor: '1' }, { data: '06/01/2026', valor: 'n/d' }])
    vi.stubGlobal('fetch', f)
    await expect(fetchSgsRange(12, '2026-01-01', '2026-01-06')).resolves.toEqual([{ date: '2026-01-02', value: 0.04 }, { date: '2026-01-05', value: 0.05 }])
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=01/01/2026&dataFinal=06/01/2026')
  })
  it('intervalos de mais de 9 anos viram várias consultas, sem repetir pontos', async () => {
    const f = json([{ data: '02/01/2026', valor: '0.04' }])
    vi.stubGlobal('fetch', f)
    await expect(fetchSgsRange(12, '2006-01-01', '2026-01-06')).resolves.toEqual([{ date: '2026-01-02', value: 0.04 }])
    const urls = f.mock.calls.map((c) => (c as unknown as [string])[0])
    expect(urls).toHaveLength(3)
    expect(urls[0]).toContain('dataInicial=01/01/2006&dataFinal=01/01/2015')
    expect(urls[1]).toContain('dataInicial=02/01/2015&dataFinal=02/01/2024')
    expect(urls[2]).toContain('dataInicial=03/01/2024&dataFinal=06/01/2026')
  })
  it('intervalo sem dados (404 do SGS) vira lista vazia; outros erros continuam erros', async () => {
    vi.stubGlobal('fetch', json({ error: 'not found' }, false, 404))
    await expect(fetchSgsRange(12, '2026-01-03', '2026-01-04')).resolves.toEqual([])
    vi.stubGlobal('fetch', json({}, false, 500))
    await expect(fetchSgsRange(12, '2026-01-03', '2026-01-04')).rejects.toMatchObject({ status: 500 })
    expect(await fetchSgsRange(12, '2026-02-01', '2026-01-01')).toEqual([])
  })
})

describe('histórico do Ibovespa', () => {
  afterEach(() => setIdTokenGetter(null))
  it('escolhe o menor período que cobre desde a primeira operação', () => {
    expect(historyRange('2026-10-15', '2026-12-16')).toBe('3mo')
    expect(historyRange('2026-01-15', '2026-12-16')).toBe('1y')
    expect(historyRange('2025-12-01', '2026-12-16')).toBe('2y')
    expect(historyRange('2020-01-01', '2026-12-16')).toBe('10y')
    expect(historyRange('2010-01-01', '2026-12-16')).toBe('max')
  })
  it('o fechamento de cada mês fica com a véspera do mês seguinte; o mês corrente, com hoje', () => {
    expect(closingDates([{ date: '2026-12-01', close: 130 }, { date: '2026-10-01', close: 100 }, { date: '2026-11-03', close: 120 }, { date: 'x', close: 1 }], '2026-12-16')).toEqual([
      { date: '2026-11-02', close: 100 }, { date: '2026-11-30', close: 120 }, { date: '2026-12-16', close: 130 },
    ])
    expect(closingDates([{ date: '2026-10-01', close: 100 }], '2026-12-16')).toEqual([{ date: '2026-10-31', close: 100 }])
  })
  it('pede ao proxy com o ID token', async () => {
    setIdTokenGetter(async () => 'ID_TOKEN')
    const f = json({ symbol: 'IBOV', points: [{ date: '2026-12-01', close: 130 }] })
    vi.stubGlobal('fetch', f)
    await expect(fetchIndexHistory('IBOV', '1y', '2026-12-16')).resolves.toEqual([{ date: '2026-12-16', close: 130 }])
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/quote?index=IBOV&range=1y')
    expect(init.headers).toEqual({ Authorization: 'Bearer ID_TOKEN' })
  })
})

describe('currency', () => {
  it('mapeia cotações', async () => {
    vi.stubGlobal('fetch', json({ USDBRL: { code: 'USD', name: 'Dólar Americano/Real Brasileiro', bid: '5.64', pctChange: '0.99' } }))
    await expect(fetchRates(['USD-BRL'])).resolves.toEqual([{ code: 'USD', name: 'Dólar Americano', bid: 5.64, changePct: 0.99 }])
  })

  describe('fetchCryptoQuote', () => {
    it('converte o par em reais para uma cotação', async () => {
      const f = json({ BTCBRL: { code: 'BTC', name: 'Bitcoin/Real Brasileiro', bid: '500000.5', pctChange: '-1.5' } })
      vi.stubGlobal('fetch', f)
      await expect(fetchCryptoQuote(' btc ')).resolves.toEqual({ symbol: 'BTC', name: 'Bitcoin', price: 500000.5, changePct: -1.5 })
      expect((f.mock.calls[0] as unknown as [string])[0]).toBe('https://economia.awesomeapi.com.br/json/last/BTC-BRL')
    })
    it('símbolo fora do formato nem chega à rede (evita injetar na URL)', async () => {
      const f = json({})
      vi.stubGlobal('fetch', f)
      for (const bad of ['', 'A', 'BTC-BRL,ETH', '../x', 'BTC?x=1', 'ABCDEFGHIJK']) {
        await expect(fetchCryptoQuote(bad)).rejects.toMatchObject({ status: 404 })
      }
      expect(f).not.toHaveBeenCalled()
    })
    it('moeda desconhecida (404 do provedor) vira erro 404', async () => {
      vi.stubGlobal('fetch', json({ status: 404, code: 'CoinNotExists' }, false, 404))
      await expect(fetchCryptoQuote('XXXX')).rejects.toMatchObject({ kind: 'http', status: 404 })
    })
  })
})

describe('news', () => {
  it('limpa HTML, interpreta data UTC e descarta feed com erro', async () => {
    vi.stubGlobal('fetch', json({ status: 'ok', items: [{ title: 'T', link: 'https://x', pubDate: '2026-12-03 10:00:00', description: '<p>Olá <b>mundo</b></p>', thumbnail: '' }] }))
    const n = (await fetchNews(NEWS_SOURCES[0]!))[0]!
    expect(n.summary).toBe('Olá mundo')
    expect(n.publishedAt?.toISOString()).toBe('2026-12-03T10:00:00.000Z')
    expect(n.image).toBeUndefined()

    vi.stubGlobal('fetch', json({ status: 'ok', items: [
      { title: 'xss', link: 'javascript:alert(1)', pubDate: '2026-12-03 10:00:00' },
      { title: 'ok', link: 'https://ok.com/a', pubDate: '2026-12-03 10:00:00', thumbnail: 'javascript:alert(2)' },
    ] }))
    const safe = await fetchNews(NEWS_SOURCES[0]!)
    expect(safe.map((x) => x.title)).toEqual(['ok'])
    expect(safe[0]!.image).toBeUndefined()

    vi.stubGlobal('fetch', json({ status: 'error' }))
    await expect(fetchNews(NEWS_SOURCES[0]!)).rejects.toThrow()
  })

  // Regressão: uma data malformada virava "Invalid Date" e derrubava a página inteira ao formatar.
  it('item com data inválida ou ausente continua listado, sem data', async () => {
    vi.stubGlobal('fetch', json({ status: 'ok', items: [
      { title: 'data lixo', link: 'https://a.com/1', pubDate: 'ontem à noite' },
      { title: 'sem data', link: 'https://a.com/2' },
      { title: 'boa', link: 'https://a.com/3', pubDate: '2026-12-03 10:00:00' },
    ] }))
    const items = await fetchNews(NEWS_SOURCES[0]!)
    expect(items.map((n) => n.title)).toEqual(['data lixo', 'sem data', 'boa'])
    expect(items.map((n) => n.publishedAt?.toISOString())).toEqual([undefined, undefined, '2026-12-03T10:00:00.000Z'])
  })
  it('descarta itens sem título', async () => {
    vi.stubGlobal('fetch', json({ status: 'ok', items: [{ link: 'https://a.com/1', pubDate: '2026-12-03 10:00:00' }, { title: '  ', link: 'https://a.com/2' }] }))
    await expect(fetchNews(NEWS_SOURCES[0]!)).resolves.toEqual([])
  })
})
