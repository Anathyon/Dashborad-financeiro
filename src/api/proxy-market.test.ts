import { CACHE_TTL, CHART_RANGES, createMemoryStore, createQuoteHandler, normalizeDividends, normalizeIncome, normalizeQuote } from '../../api/quote'

type Reply = (url: string) => Response | Promise<Response>
const ok = (body: unknown) => new Response(JSON.stringify(body))

/** Proxy com o provedor simulado por URL (cada teste decide o que a brapi responde). */
function setup(reply: Reply, over: Partial<Parameters<typeof createQuoteHandler>[0]> = {}) {
  const fetchImpl = vi.fn(async (url: string) => reply(url))
  const handler = createQuoteHandler({
    brapiToken: 'SERVER_SECRET', projectId: 'p', verifyToken: async (t) => { if (t !== 'good') throw new Error('bad'); return 'uid-1' },
    fetchImpl: fetchImpl as unknown as typeof fetch, sleep: async () => {}, ...over,
  })
  const call = (qs: string, auth = true) => handler(new Request(`https://app.test/api/quote${qs}`, auth ? { headers: { Authorization: 'Bearer good' } } : {}))
  const urls = () => fetchImpl.mock.calls.map((c) => c[0])
  return { call, fetchImpl, urls }
}

const t = (iso: string) => Date.parse(`${iso}T13:00:00Z`) / 1000

describe('?ticker= (cotação completa)', () => {
  it('traz os dados do dia e de 52 semanas, e só o logo da própria brapi', () => {
    const quote = normalizeQuote({
      symbol: 'WEGE3', longName: 'WEG S.A.', regularMarketPrice: 46.6, regularMarketChangePercent: 1.2, regularMarketChange: 0.55,
      regularMarketPreviousClose: 46.05, regularMarketOpen: 46.1, regularMarketDayHigh: 47, regularMarketDayLow: 45.9,
      regularMarketVolume: 1000, marketCap: 2e11, fiftyTwoWeekLow: 35, fiftyTwoWeekHigh: 58, logourl: 'https://icons.brapi.dev/icons/WEGE3.svg',
      regularMarketTime: '2026-12-17T20:07:00.000Z', secret: 'x',
    }, 'WEGE3')
    expect(quote).toEqual({
      symbol: 'WEGE3', name: 'WEG S.A.', price: 46.6, changePct: 1.2, change: 0.55, previousClose: 46.05, open: 46.1, dayHigh: 47,
      dayLow: 45.9, volume: 1000, marketCap: 2e11, yearLow: 35, yearHigh: 58, logo: 'https://icons.brapi.dev/icons/WEGE3.svg',
      time: '2026-12-17T20:07:00.000Z',
    })
  })

  it.each(['https://evil.example/x.svg', 'javascript:alert(1)', 'https://icons.brapi.dev/icons/BRAPI.svg', 'http://icons.brapi.dev/icons/A.svg'])(
    'descarta logo fora do domínio da brapi ou genérico: %s', (logourl) => {
      expect(normalizeQuote({ regularMarketPrice: 1, logourl }, 'ABCD3')?.logo).toBeUndefined()
    })
})

describe('?history= (gráfico de um ativo)', () => {
  const points = { results: [{ historicalDataPrice: [
    { date: t('2026-12-02'), close: 40, adjustedClose: 39.5, volume: 1200 },
    { date: t('2026-12-01'), close: 38 },
    { date: t('2026-12-03'), close: 0 },
    { date: 'x', close: 1 },
  ] }] }

  it.each(Object.entries(CHART_RANGES))('período %s usa o intervalo %s', async (range, interval) => {
    const { call, urls } = setup(() => ok(points))
    const res = await call(`?history=petr4&range=${range}`)
    expect(res.status).toBe(200)
    expect(urls()[0]).toBe(`https://brapi.dev/api/quote/PETR4?range=${range}&interval=${interval}`)
    expect(await res.json()).toEqual({ symbol: 'PETR4', range, interval, points: [{ date: '2026-12-01', close: 38 }, { date: '2026-12-02', close: 40, adjClose: 39.5, volume: 1200 }] })
  })

  it('aceita o Ibovespa pelo nome (o símbolo do provedor nunca vem do cliente)', async () => {
    const { call, urls } = setup(() => ok(points))
    expect((await call('?history=IBOV&range=1y')).status).toBe(200)
    expect(urls()[0]).toBe('https://brapi.dev/api/quote/%5EBVSP?range=1y&interval=1d')
  })

  it.each(['?history=PETR4', '?history=PETR4&range=3d', '?history=../x&range=1y', '?history=PETR4&range=1y%26token%3Dx', '?history=%5EBVSP&range=1y'])(
    'rejeita %s', async (qs) => {
      const { call, fetchImpl } = setup(() => ok(points))
      expect((await call(qs)).status).toBe(400)
      expect(fetchImpl).not.toHaveBeenCalled()
    })

  it('o diário fica menos tempo em cache que o semanal/mensal', async () => {
    // quarta-feira, 12h em Brasília: pregão aberto
    const open = Date.UTC(2026, 11, 16, 15, 0, 0)
    const store = createMemoryStore(() => open)
    const spy = vi.spyOn(store, 'set')
    const { call } = setup(() => ok(points), { store, now: () => open })
    await call('?history=PETR4&range=1y')
    await call('?history=PETR4&range=5y')
    expect(spy.mock.calls.map((c) => c[2])).toEqual([CACHE_TTL.historyDaily, CACHE_TTL.history])
  })

  it('período fora do plano vira plan_limit', async () => {
    const { call } = setup(() => new Response('{}', { status: 403 }))
    const res = await call('?history=PETR4&range=max')
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'plan_limit' })
  })
})

describe('?asset= (fundamentos, proventos e FII)', () => {
  const stock = {
    symbol: 'WEGE3', longName: 'WEG S.A.', shortName: 'WEG ON', regularMarketPrice: 46.6, logourl: 'https://icons.brapi.dev/icons/WEGE3.svg', currency: 'BRL',
    historicalDataPrice: [
      { date: 1_764_558_000, close: 45.1, adjustedClose: 44.9, volume: 1000 },
      { date: 1_767_236_400, close: 46.6, adjustedClose: 46.6, volume: 800 },
    ],
    summaryProfile: { sectorDisp: 'Bens Industriais', industryDisp: 'Máquinas', website: 'https://www.weg.net', city: 'Jaraguá do Sul', state: 'SC', longBusinessSummary: 'Motores elétricos.', fullTimeEmployees: 40000, phone: 'x' },
    defaultKeyStatistics: { priceToBook: 9.8, trailingEps: 1.49, bookValue: 4.75, enterpriseToEbitda: 21.6, marketCap: 1.9e11, sharesOutstanding: 4.2e9, '52WeekChange': -0.1, sharesShort: null, junk: 'x' },
    financialData: { returnOnEquity: 0.31, profitMargins: 0.16, totalRevenue: 4e10, netDebtToEbitda: null, currentPrice: null },
    incomeStatementHistory: [
      { type: 'yearly', endDate: '2024-12-31', totalRevenue: 38e9, netIncome: 5.7e9, ebit: 7e9 },
      { type: 'yearly', endDate: '2025-12-31', totalRevenue: 40e9, netIncome: 6.2e9 },
      { type: 'quarterly', endDate: '2025-09-30', totalRevenue: 10e9 },
    ],
    balanceSheetHistory: [
      { type: 'yearly', endDate: '2024-12-31', totalStockholderEquity: 18e9 },
      { type: 'yearly', endDate: '2025-12-31', totalStockholderEquity: 20e9, totalAssets: 40e9, cash: 3e9 },
    ],
    dividendsData: { cashDividends: [
      { label: 'JCP', rate: 0.0876, lastDatePrior: '2026-12-18T03:00:00.000Z', paymentDate: '2027-03-10T03:00:00.000Z' },
      { label: 'DIVIDENDO', rate: 0.2, lastDatePrior: '2026-06-18T03:00:00.000Z', paymentDate: null },
      { label: 'DIVIDENDO', rate: -1, lastDatePrior: '2026-01-01' },
      { label: 'DIVIDENDO', rate: 0.1 },
    ] },
  }

  it('ação: só os campos usados, com nomes estáveis, e sem chamar os dados de FII', async () => {
    const { call, urls } = setup(() => ok({ results: [stock] }))
    const res = await call('?asset=wege3')
    expect(res.status).toBe(200)
    // uma consulta só: fundamentos, proventos, cotação e histórico mensal (a cota da brapi é mensal)
    expect(urls()).toEqual(['https://brapi.dev/api/quote/WEGE3?modules=summaryProfile,defaultKeyStatistics,financialData,incomeStatementHistory,balanceSheetHistory&dividends=true&range=max&interval=1mo'])
    expect(await res.json()).toEqual({
      symbol: 'WEGE3', name: 'WEG S.A.', shortName: 'WEG ON', logo: 'https://icons.brapi.dev/icons/WEGE3.svg', currency: 'BRL', kind: 'stock',
      profile: { sector: 'Bens Industriais', industry: 'Máquinas', website: 'https://www.weg.net/', city: 'Jaraguá do Sul', state: 'SC', summary: 'Motores elétricos.', employees: 40000 },
      stats: { marketCap: 1.9e11, sharesOutstanding: 4.2e9, bookValuePerShare: 4.75, priceToBook: 9.8, eps: 1.49, evToEbitda: 21.6, yearChange: -0.1 },
      financial: { revenue: 4e10, profitMargin: 0.16, roe: 0.31 },
      income: [{ year: 2024, revenue: 38e9, ebit: 7e9, netIncome: 5.7e9 }, { year: 2025, revenue: 40e9, netIncome: 6.2e9 }],
      balance: { date: '2025-12-31', totalAssets: 40e9, equity: 20e9, cash: 3e9 },
      dividends: [
        { type: 'JCP', rate: 0.0876, comDate: '2026-12-18', paymentDate: '2027-03-10' },
        { type: 'DIVIDENDO', rate: 0.2, comDate: '2026-06-18' },
      ],
      quote: { symbol: 'WEGE3', name: 'WEG S.A.', price: 46.6, changePct: 0, logo: 'https://icons.brapi.dev/icons/WEGE3.svg' },
      monthly: [{ date: '2025-12-01', close: 45.1, adjClose: 44.9, volume: 1000 }, { date: '2026-01-01', close: 46.6, adjClose: 46.6, volume: 800 }],
    })
  })

  it('site que não é http(s) é descartado', async () => {
    const { call } = setup(() => ok({ results: [{ ...stock, summaryProfile: { website: 'javascript:alert(1)' } }] }))
    const body = await (await call('?asset=WEGE3')).json()
    expect(body.profile).toEqual({})
  })

  it('FII: junta indicadores e vacância (até 3 consultas, todas em cache juntas)', async () => {
    const fii = { symbol: 'KNRI11', longName: 'Kinea Renda', regularMarketPrice: 147.39, dividendsData: { cashDividends: [{ label: 'RENDIMENTO', rate: 1.1, lastDatePrior: '2026-11-30T03:00:00Z', paymentDate: '2026-12-14T03:00:00Z', relatedTo: 'NOVEMBRO 2026' }] } }
    const { call, urls } = setup((url) => {
      if (url.includes('/fii/indicators')) return ok({ fiis: [{ symbol: 'KNRI11', priceToNav: 0.9, dividendYield12m: 0.091, totalInvestors: 310174, navPerShare: 163.66, segmentoAtuacao: 'Multicategoria', segmentType: 'tijolo', tipoGestao: 'Ativa', administratorName: 'INTRAG', administratorPhone1: 'x', asOfDate: '2026-11-01 00:00:00+00' }] })
      if (url.includes('/fii/properties')) return ok({ fiis: [{ referenceDate: '2026-09-30', summary: { count: 17, vacancyRate: 0.0007 } }] })
      return ok({ results: [fii] })
    })
    const body = await (await call('?asset=KNRI11')).json()
    expect(urls()).toEqual([
      'https://brapi.dev/api/quote/KNRI11?modules=summaryProfile,defaultKeyStatistics,financialData,incomeStatementHistory,balanceSheetHistory&dividends=true&range=max&interval=1mo',
      'https://brapi.dev/api/v2/fii/indicators?symbols=KNRI11',
      'https://brapi.dev/api/v2/fii/properties?symbols=KNRI11',
    ])
    expect(body.kind).toBe('fii')
    expect(body.fii).toEqual({
      navPerShare: 163.66, priceToNav: 0.9, dy12m: 0.091, investors: 310174, segment: 'Multicategoria', type: 'tijolo', management: 'Ativa',
      administrator: 'INTRAG', asOf: '2026-11-01', vacancy: 0.0007, properties: 17, propertiesDate: '2026-09-30',
    })
    expect(body.dividends).toEqual([{ type: 'RENDIMENTO', rate: 1.1, comDate: '2026-11-30', paymentDate: '2026-12-14', relatedTo: 'NOVEMBRO 2026' }])
  })

  it('final 11 que não é FII (unit, ETF) segue como ação; falha nos dados de FII não derruba a página', async () => {
    const unit = setup((url) => (url.includes('/fii/') ? ok({ fiis: [] }) : ok({ results: [{ ...stock, symbol: 'TAEE11' }] })))
    expect((await (await unit.call('?asset=TAEE11')).json()).kind).toBe('stock')
    expect(unit.urls()).toHaveLength(2) // sem a consulta de imóveis

    const down = setup((url) => (url.includes('/fii/') ? new Response('', { status: 500 }) : ok({ results: [{ ...stock, symbol: 'KNRI11' }] })))
    const res = await down.call('?asset=KNRI11')
    expect(res.status).toBe(200)
    expect((await res.json()).fii).toBeUndefined()
  })

  it('ativo inexistente vira 404; módulo fora do plano, plan_limit', async () => {
    expect((await setup(() => ok({ results: [{ symbol: 'XXXX3' }] })).call('?asset=XXXX3')).status).toBe(404)
    expect((await setup(() => new Response('', { status: 404 })).call('?asset=XXXX3')).status).toBe(404)
    const limited = await setup(() => new Response('', { status: 403 })).call('?asset=WEGE3')
    expect(limited.status).toBe(403)
    expect(await limited.json()).toEqual({ error: 'plan_limit' })
  })

  it('cada consulta ao provedor conta no limite global', async () => {
    const { call } = setup((url) => (url.includes('/fii/') ? ok({ fiis: [] }) : ok({ results: [stock] })), { globalLimitPerMinute: 1, now: () => 0 })
    const res = await call('?asset=TAEE11') // 2 consultas: a segunda estoura o limite
    expect(res.status).toBe(429)
  })

  it('exige login', async () => {
    const { call, fetchImpl } = setup(() => ok({ results: [stock] }))
    expect((await call('?asset=WEGE3', false)).status).toBe(401)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('normalizadores de DRE e proventos', () => {
  it('DRE: um ano por linha, só anual, em ordem', () => {
    expect(normalizeIncome([
      { type: 'yearly', endDate: '2025-12-31', netIncome: 2 },
      { type: 'yearly', endDate: '2025-12-31', netIncome: 99 },
      { type: 'yearly', endDate: '2023-12-31', totalRevenue: 1 },
      { endDate: 'x' }, null, 'lixo',
    ])).toEqual([{ year: 2023, revenue: 1 }, { year: 2025, netIncome: 2 }])
    expect(normalizeIncome(undefined)).toEqual([])
  })

  it('proventos: do mais recente ao mais antigo, sem valores inválidos', () => {
    expect(normalizeDividends([
      { label: 'dividendo', rate: 1, lastDatePrior: '2025-01-02' },
      { label: 'JCP', rate: 2, lastDatePrior: '2026-01-02' },
      { label: 'JCP', rate: Number.NaN, lastDatePrior: '2026-01-02' },
      { rate: 1, lastDatePrior: '2026-01-02' },
    ])).toEqual([{ type: 'JCP', rate: 2, comDate: '2026-01-02' }, { type: 'DIVIDENDO', rate: 1, comDate: '2025-01-02' }])
  })
})

describe('?list= (busca e explorador)', () => {
  const list = (n: number, extra: (i: number) => object = () => ({})) => ok({
    totalPages: 500,
    stocks: [
      ...Array.from({ length: n }, (_, i) => ({ stock: `AAAA${(i % 9) + 1}`.slice(0, 5) + (i > 8 ? String(i) : ''), name: `Empresa ${i}`, close: 10 + i, change: i - 5, volume: 1000 - i, market_cap: 1e9, logo: 'https://icons.brapi.dev/icons/X.svg', sector: 'Finance', type: 'stock', subType: 'stock', ...extra(i) })),
      { stock: 'PETR4F', name: 'Fracionário', close: 1, change: 99 },
      { stock: '../x', name: 'Inválido' },
    ],
  })

  it('busca: codifica o texto, tira o mercado fracionário e limita a 12 resultados', async () => {
    const { call, urls } = setup(() => list(20))
    const res = await call('?list=search&q=ita%C3%BA%20unibanco')
    expect(res.status).toBe(200)
    expect(urls()[0]).toBe('https://brapi.dev/api/quote/list?search=ita%C3%BA%20unibanco&limit=20')
    const { items } = await res.json()
    expect(items).toHaveLength(12)
    expect(items.some((i: { symbol: string }) => i.symbol === 'PETR4F' || i.symbol === '../x')).toBe(false)
    expect(items[0]).toEqual({ symbol: 'AAAA1', name: 'Empresa 0', price: 10, changePct: -5, volume: 1000, marketCap: 1e9, logo: 'https://icons.brapi.dev/icons/X.svg', sector: 'Finance', type: 'stock' })
  })

  it.each(['?list=search&q=a', '?list=search&q=%3Cscript%3E', '?list=search&q=a%26token%3Dx', '?list=search', '?list=browse&category=cripto', '?list=browse&category=acoes&sort=random', '?list=browse&category=acoes&page=0', '?list=browse&category=acoes&page=1.5', '?list=browse&category=acoes&page=101', '?list=outra'])(
    'rejeita %s', async (qs) => {
      const { call, fetchImpl } = setup(() => list(1))
      expect((await call(qs)).status).toBe(400)
      expect(fetchImpl).not.toHaveBeenCalled()
    })

  it.each([
    ['acoes', 'type=stock'], ['fiis', 'subType=fii'], ['etfs', 'subType=etf'], ['bdrs', 'type=bdr'],
  ])('explorador %s por valor de mercado: paginado pela brapi', async (category, filter) => {
    const { call, urls } = setup(() => list(3))
    const body = await (await call(`?list=browse&category=${category}&sort=marketcap&page=2`)).json()
    expect(urls()[0]).toBe(`https://brapi.dev/api/quote/list?${filter}&sortBy=market_cap_basic&sortOrder=desc&limit=30&page=2`)
    expect(body.page).toBe(2)
    expect(body.totalPages).toBe(100) // limitado: ninguém pagina 500 páginas, e o parâmetro só aceita até 100
  })

  it('mais negociados: pelo dinheiro que girou (preço × quantidade), paginado entre os 200 de maior quantidade', async () => {
    // preço 10+i e quantidade 1000−i·50: o giro cresce até o meio e depois cai
    const { call, urls } = setup(() => list(40, (i) => ({ volume: 1000 - i * 20 })))
    const first = await (await call('?list=browse&category=fiis&sort=volume')).json()
    expect(urls()[0]).toBe('https://brapi.dev/api/quote/list?subType=fii&sortBy=volume&sortOrder=desc&limit=200')
    const traded = first.items.map((i: { price: number; volume: number }) => i.price * i.volume)
    expect(traded).toEqual([...traded].sort((a: number, b: number) => b - a))
    expect(first).toMatchObject({ page: 1, totalPages: 2 })
    expect(first.items).toHaveLength(30)
    const second = await (await call('?list=browse&category=fiis&sort=volume&page=2')).json()
    expect(second.items).toHaveLength(10)
    expect(second.items[0].price * second.items[0].volume).toBeLessThanOrEqual(traded.at(-1))
  })

  it('altas e baixas do dia saem dos 200 mais negociados com giro mínimo, em ordem', async () => {
    // giro = preço × quantidade; o último (R$ 100 mil) fica de fora
    const { call, urls } = setup(() => list(6, (i) => ({ volume: i === 5 ? 10_000 : 100_000 })))
    const gainers = await (await call('?list=browse&category=acoes&sort=gainers')).json()
    expect(urls()[0]).toBe('https://brapi.dev/api/quote/list?type=stock&sortBy=volume&sortOrder=desc&limit=200')
    expect(gainers.items.map((i: { changePct: number }) => i.changePct)).toEqual([-1, -2, -3, -4, -5])
    const losers = await (await call('?list=browse&category=acoes&sort=losers')).json()
    expect(losers.items.map((i: { changePct: number }) => i.changePct)).toEqual([-5, -4, -3, -2, -1])
  })
})
