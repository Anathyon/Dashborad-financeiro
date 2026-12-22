import { CACHE_TTL, cachePlan, createMemoryStore, createQuoteHandler, marketTtl } from '../../api/quote'

type Reply = (url: string) => Response | Promise<Response>
const ok = (body: unknown) => new Response(JSON.stringify(body))
const at = (iso: string) => Date.parse(iso)
const HOUR = 3600

// Dezembro de 2026: dia 16 é quarta, 18 é sexta, 19 sábado, 20 domingo e 21 segunda. Brasília = UTC−3.
/** Quarta-feira, 12h em Brasília: pregão aberto. */
const OPEN = at('2026-12-16T15:00:00Z')

const item = (stock: string, close: number, change: number, extra: Record<string, unknown> = {}) =>
  ({ stock, name: `${stock} S.A.`, close, change, volume: 1000, market_cap: 1e9, logo: `https://icons.brapi.dev/icons/${stock}.svg`, type: 'stock', ...extra })
const LIST_1 = 'https://brapi.dev/api/quote/list?limit=2000&page=1&sortBy=volume&sortOrder=desc'
const LIST_2 = 'https://brapi.dev/api/quote/list?limit=2000&page=2&sortBy=volume&sortOrder=desc'

/** A brapi simulada: o mercado em 2 páginas da lista e a consulta individual de um ativo fora dela. */
const market: Reply = (url) => {
  if (url === LIST_1) return ok({ stocks: [item('PETR4', 40.6, 1.3), item('VALE3', 60, -0.5), item('ZERO3', 0, 0)], currentPage: 1, totalPages: 2 })
  if (url === LIST_2) return ok({ stocks: [item('HGLG11', 160, 0.2, { type: 'fund', logo: 'https://icons.brapi.dev/icons/BRAPI.svg' })], currentPage: 2, totalPages: 2 })
  if (url === 'https://brapi.dev/api/quote/XPTO3') return ok({ results: [{ symbol: 'XPTO3', longName: 'Xpto', regularMarketPrice: 5, regularMarketChangePercent: 1 }] })
  return new Response('', { status: 404 })
}

function setup(reply: Reply = market, over: Partial<Parameters<typeof createQuoteHandler>[0]> = {}) {
  const fetchImpl = vi.fn(async (url: string) => reply(url))
  const handler = createQuoteHandler({
    brapiToken: 'SERVER_SECRET', projectId: 'p', verifyToken: async (t) => { if (t !== 'good') throw new Error('bad'); return 'uid-1' },
    fetchImpl: fetchImpl as unknown as typeof fetch, sleep: async () => {}, now: () => OPEN, ...over,
  })
  const call = (qs: string, headers: Record<string, string> = { Authorization: 'Bearer good' }) => handler(new Request(`https://app.test/api/quote${qs}`, { headers }))
  const urls = () => fetchImpl.mock.calls.map((c) => c[0])
  return { call, handler, fetchImpl, urls }
}

describe('marketTtl: o cache acompanha o pregão da B3', () => {
  it('pregão aberto: o tempo pedido', () => {
    expect(marketTtl(OPEN + 7 * 60_000, 900)).toBe(900)
  })

  it('alinhado: só até o fim da janela de 15 min do relógio (com um mínimo de 1 min)', () => {
    expect(marketTtl(OPEN, 900, true)).toBe(900)
    expect(marketTtl(OPEN + 7 * 60_000, 900, true)).toBe(8 * 60)
    expect(marketTtl(OPEN + 14 * 60_000 + 30_000, 900, true)).toBe(60)
  })

  it('depois das 19h: até as 10h do dia seguinte', () => {
    expect(marketTtl(at('2026-12-16T22:00:00Z'), 900)).toBe(15 * HOUR)
    expect(marketTtl(at('2026-12-16T22:00:00Z'), 900, true)).toBe(15 * HOUR)
  })

  it('antes das 10h num dia útil: até a abertura do mesmo dia', () => {
    expect(marketTtl(at('2026-12-17T12:30:00Z'), 900)).toBe(30 * 60)
  })

  it('sexta à noite e fim de semana: até segunda às 10h', () => {
    expect(marketTtl(at('2026-12-18T23:00:00Z'), 900)).toBe(62 * HOUR) // sexta, 20h
    expect(marketTtl(at('2026-12-19T15:00:00Z'), 900)).toBe(46 * HOUR) // sábado, 12h
    expect(marketTtl(at('2026-12-20T11:00:00Z'), 900)).toBe(26 * HOUR) // domingo, 8h
  })

  it('o plano de cache: preço acompanha o pregão; fundamentos e histórico longo ficam ao menos 6 h', () => {
    const friday8pm = at('2026-12-18T23:00:00Z')
    const beforeOpen = at('2026-12-17T12:30:00Z')
    expect(cachePlan({ kind: 'quote', ticker: 'PETR4' }, OPEN + 7 * 60_000).ttl).toBe(8 * 60)
    expect(cachePlan({ kind: 'quote', ticker: 'PETR4' }, friday8pm).ttl).toBe(62 * HOUR)
    expect(cachePlan({ kind: 'asset', ticker: 'WEGE3' }, beforeOpen).ttl).toBe(CACHE_TTL.asset)
    expect(cachePlan({ kind: 'asset', ticker: 'WEGE3' }, friday8pm).ttl).toBe(62 * HOUR)
    const daily = { kind: 'history', ticker: 'WEGE3', symbol: 'WEGE3', range: '1y', interval: '1d' } as const
    expect(cachePlan(daily, OPEN).ttl).toBe(CACHE_TTL.historyDaily)
    expect(cachePlan(daily, friday8pm).ttl).toBe(62 * HOUR)
    expect(cachePlan({ ...daily, range: '5y', interval: '1wk' }, OPEN).ttl).toBe(CACHE_TTL.history)
    expect(cachePlan({ kind: 'browse', category: 'acoes', filter: 'type=stock', sort: 'volume', page: 1 }, friday8pm).ttl).toBe(62 * HOUR)
    expect(cachePlan({ kind: 'search', q: 'itau' }, friday8pm).ttl).toBe(CACHE_TTL.search)
  })
})

describe('?ticker=: cotação pelo retrato do mercado (lista da brapi, sem gastar a cota)', () => {
  it('na primeira cotação busca as 2 páginas da lista; as outras saem do mesmo retrato', async () => {
    const { call, urls } = setup()
    const res = await call('?ticker=PETR4')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ symbol: 'PETR4', name: 'PETR4 S.A.', price: 40.6, changePct: 1.3, logo: 'https://icons.brapi.dev/icons/PETR4.svg' })
    expect(urls()).toEqual([LIST_1, LIST_2])

    // da segunda página, sem o logo genérico
    expect(await (await call('?ticker=HGLG11')).json()).toEqual({ symbol: 'HGLG11', name: 'HGLG11 S.A.', price: 160, changePct: 0.2 })
    expect((await call('?ticker=vale3')).status).toBe(200)
    expect(urls()).toHaveLength(2)
  })

  it('ativo fora da lista (ou sem preço nela): a consulta individual, que gasta a cota', async () => {
    const { call, urls } = setup()
    expect(await (await call('?ticker=XPTO3')).json()).toMatchObject({ symbol: 'XPTO3', price: 5 })
    expect(urls()).toEqual([LIST_1, LIST_2, 'https://brapi.dev/api/quote/XPTO3'])
    expect((await call('?ticker=ZERO3')).status).toBe(404) // preço zero na lista e desconhecido na consulta individual
  })

  it('lista fora do ar: cai na consulta individual, não guarda retrato e só tenta a lista de novo depois de 1 min', async () => {
    let t = OPEN
    const { call, urls } = setup((url) => (url.includes('/list') ? new Response('', { status: 500 }) : market(url.replace(/PETR4|VALE3|ITUB4/, 'XPTO3'))), { now: () => t })
    expect((await call('?ticker=PETR4')).status).toBe(200)
    expect((await call('?ticker=VALE3')).status).toBe(200)
    expect(urls()).toEqual([LIST_1, 'https://brapi.dev/api/quote/PETR4', 'https://brapi.dev/api/quote/VALE3'])
    t = OPEN + 61_000
    expect((await call('?ticker=ITUB4')).status).toBe(200)
    expect(urls().slice(3)).toEqual([LIST_1, 'https://brapi.dev/api/quote/ITUB4'])
  })

  it('lista fora do ar depois de o retrato vencer: o último retrato ainda serve (sem gastar a cota) por até 1 h', async () => {
    let t = OPEN + 10 * 60_000 // retrato vale até 12h15
    let listUp = true
    const { call, urls } = setup((url) => (url.includes('/list') && !listUp ? new Response('', { status: 500 }) : market(url)), { now: () => t })
    await call('?ticker=PETR4')
    listUp = false
    t = OPEN + 20 * 60_000 // vencido há 5 min
    expect(await (await call('?ticker=VALE3')).json()).toMatchObject({ symbol: 'VALE3', price: 60 })
    expect(urls()).toEqual([LIST_1, LIST_2, LIST_1]) // tentou a lista, falhou, usou o retrato anterior
    t = OPEN + 15 * 60_000 + 3601_000 // vencido há mais de 1 h: aí sim a consulta individual
    expect((await call('?ticker=HGLG11')).status).toBe(404)
    expect(urls().slice(3)).toEqual([LIST_1, 'https://brapi.dev/api/quote/HGLG11'])
  })

  it('uma página faltando: nada de retrato pela metade', async () => {
    const { call, urls } = setup((url) => (url === LIST_2 ? new Response('', { status: 500 }) : market(url)))
    expect((await call('?ticker=PETR4')).status).toBe(404) // sem retrato, PETR4 vai à consulta individual (aqui, 404)
    expect(urls()).toEqual([LIST_1, LIST_2, 'https://brapi.dev/api/quote/PETR4'])
  })

  it('pedidos ao mesmo tempo esperam a mesma busca do retrato', async () => {
    const { call, urls } = setup()
    const results = await Promise.all(['PETR4', 'VALE3', 'HGLG11'].map((t) => call(`?ticker=${t}`)))
    expect(results.map((r) => r.status)).toEqual([200, 200, 200])
    expect(urls()).toEqual([LIST_1, LIST_2])
  })

  it('o retrato vence no fim da janela de 15 min e a cotação vence junto', async () => {
    let t = OPEN + 10 * 60_000 // 12h10: vale até 12h15
    const store = createMemoryStore(() => t)
    const set = vi.spyOn(store, 'set')
    const { call, urls } = setup(market, { store, now: () => t })
    await call('?ticker=PETR4')
    expect(set.mock.calls.map(([key, , ttl]) => [key, ttl])).toEqual([['quote:snap', 300], ['quote:q:PETR4', 300]])

    t = OPEN + 14 * 60_000
    expect((await call('?ticker=VALE3')).headers.get('X-Cache')).toBe('MISS')
    expect(urls()).toHaveLength(2) // ainda o mesmo retrato

    t = OPEN + 15 * 60_000 + 1000
    expect((await call('?ticker=PETR4')).headers.get('X-Cache')).toBe('MISS')
    expect(urls()).toEqual([LIST_1, LIST_2, LIST_1, LIST_2])
  })

  it('o retrato fica no armazenamento compartilhado: outra instância não consulta a lista', async () => {
    const store = createMemoryStore(() => OPEN)
    await setup(market, { store }).call('?ticker=PETR4')
    const other = setup(market, { store })
    expect(await (await other.call('?ticker=VALE3')).json()).toMatchObject({ symbol: 'VALE3', price: 60 })
    expect(other.urls()).toEqual([])
  })

  it('retrato estragado no armazenamento é ignorado (busca de novo)', async () => {
    const store = createMemoryStore(() => OPEN)
    await store.set('quote:snap', '{quebrado', 900)
    const { call, urls } = setup(market, { store })
    expect((await call('?ticker=PETR4')).status).toBe(200)
    expect(urls()).toEqual([LIST_1, LIST_2])
  })

  it('desligado (listQuotes: false): toda cotação é uma consulta individual', async () => {
    const { call, urls } = setup(market, { listQuotes: false })
    await call('?ticker=XPTO3')
    expect(urls()).toEqual(['https://brapi.dev/api/quote/XPTO3'])
  })
})

describe('proteção da cota da brapi (1.000 consultas por 30 dias para o app inteiro)', () => {
  it('código inexistente: o 404 fica no cache por 1 h e o próximo pedido igual não gasta a cota', async () => {
    let t = OPEN
    const { call, urls } = setup(market, { now: () => t })
    expect((await call('?ticker=ZZZZ9')).status).toBe(404)
    const again = await call('?ticker=ZZZZ9')
    expect(again.status).toBe(404)
    expect(await again.json()).toEqual({ error: 'not_found' })
    expect(again.headers.get('X-Cache')).toBe('HIT')
    expect(urls().filter((u) => u.endsWith('/ZZZZ9'))).toHaveLength(1)
    t = OPEN + 3601_000
    await call('?ticker=ZZZZ9')
    expect(urls().filter((u) => u.endsWith('/ZZZZ9'))).toHaveLength(2)
  })

  it('fora do plano: o 403 também fica no cache', async () => {
    const { call, urls } = setup((url) => (url.includes('range=') ? new Response('', { status: 402 }) : market(url)))
    expect((await call('?history=PETR4&range=5y')).status).toBe(403)
    const again = await call('?history=PETR4&range=5y')
    expect(await again.json()).toEqual({ error: 'plan_limit' })
    expect(urls()).toHaveLength(1)
  })

  it('cada pessoa tem um limite diário de consultas que gastam a cota; a cotação pela lista continua livre', async () => {
    let t = OPEN
    const asset = (url: string) => (url.includes('modules=') ? ok({ results: [{ symbol: 'X', regularMarketPrice: 10 }] }) : market(url))
    const { call, urls } = setup(asset, { dailyQuotaPerUser: 2, now: () => t })
    expect((await call('?asset=PETR4')).status).toBe(200)
    expect((await call('?asset=VALE3')).status).toBe(200)
    const blocked = await call('?asset=ITUB4')
    expect(blocked.status).toBe(429)
    expect(await blocked.json()).toEqual({ error: 'daily_limit' })
    expect(blocked.headers.get('Retry-After')).toBe(String(12 * HOUR)) // até a meia-noite de Brasília
    expect((await call('?ticker=PETR4')).status).toBe(200) // retrato do mercado: não conta
    expect(urls()).toHaveLength(4) // 2 ativos + 2 páginas da lista; o terceiro ativo nem saiu
    t = OPEN + (12 * HOUR + 1) * 1000 // 00h00min01s do dia seguinte
    expect((await call('?asset=ITUB4')).status).toBe(200)
  })

  it('no limite, os dados extras de FII são pulados sem derrubar a página do ativo', async () => {
    const asset = (url: string) => (url.includes('modules=') ? ok({ results: [{ symbol: 'HGLG11', regularMarketPrice: 160 }] }) : ok({ fiis: [{ symbol: 'HGLG11' }] }))
    const { call, urls } = setup(asset, { dailyQuotaPerUser: 1 })
    expect((await call('?asset=HGLG11')).status).toBe(200)
    expect(urls()).toHaveLength(1)
  })

  it('limite diário geral (opcional) soma todos os usuários', async () => {
    const asset = (url: string) => (url.includes('modules=') ? ok({ results: [{ symbol: 'X', regularMarketPrice: 10 }] }) : market(url))
    let uid = 'a'
    const { call } = setup(asset, { dailyQuotaGlobal: 1, verifyToken: async () => uid })
    expect((await call('?asset=PETR4')).status).toBe(200)
    uid = 'b'
    expect((await call('?asset=VALE3')).status).toBe(429)
  })

  it.each([
    ['?list=browse&category=constructor'], ['?list=browse&category=__proto__'], ['?list=browse&category=toString'],
    ['?history=PETR4&range=toString'], ['?history=PETR4&range=constructor'], ['?index=CONSTRUCTOR&range=1y'],
  ])('nomes do protótipo não passam pelas listas fechadas: %s', async (qs) => {
    const { call, fetchImpl } = setup()
    expect((await call(qs)).status).toBe(400)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('armazenamento compartilhado fora do ar: os limites continuam valendo (contados na memória)', async () => {
    const broken = createMemoryStore(() => OPEN)
    broken.incr = async () => { throw new Error('redis fora') }
    broken.get = async () => { throw new Error('redis fora') }
    broken.set = async () => { throw new Error('redis fora') }
    const { call } = setup(market, { store: broken, limitPerMinute: 1 })
    expect((await call('?ticker=PETR4')).status).toBe(200)
    expect((await call('?ticker=PETR4')).status).toBe(429)
  })

  it('resposta estragada no cache conta como ausente (busca de novo)', async () => {
    const store = createMemoryStore(() => OPEN)
    await store.set('quote:q:PETR4', '{quebrado', 900)
    const { call } = setup(market, { store })
    expect(await (await call('?ticker=PETR4')).json()).toMatchObject({ symbol: 'PETR4' })
  })
})

describe('CORS: o app servido pelo Firebase Hosting chama o proxy da Vercel', () => {
  const origin = 'https://proj.web.app'
  const preflight = (h: ReturnType<typeof setup>['handler'], from: string) => h(new Request('https://app.test/api/quote?ticker=PETR4', {
    method: 'OPTIONS', headers: { Origin: from, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
  }))

  it('preflight de um endereço aceito: 204 com método e cabeçalhos permitidos', async () => {
    const { handler, fetchImpl } = setup(market, { allowedOrigins: [origin] })
    const res = await preflight(handler, origin)
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin)
    expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET')
    expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Authorization, X-Firebase-AppCheck')
    expect(res.headers.get('Vary')).toBe('Origin')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('outro endereço: preflight recusado e respostas sem cabeçalho de CORS', async () => {
    const { handler, call } = setup(market, { allowedOrigins: [origin] })
    expect((await preflight(handler, 'https://evil.example')).status).toBe(403)
    const res = await call('?ticker=PETR4', { Authorization: 'Bearer good', Origin: 'https://evil.example' })
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })

  it('endereço aceito: as respostas levam o CORS, inclusive os erros (o app lê o 401)', async () => {
    const { call } = setup(market, { allowedOrigins: [origin] })
    const res = await call('?ticker=PETR4', { Authorization: 'Bearer good', Origin: origin })
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin)
    const denied = await call('?ticker=PETR4', { Origin: origin })
    expect(denied.status).toBe(401)
    expect(denied.headers.get('Access-Control-Allow-Origin')).toBe(origin)
  })

  it('o CORS não dispensa o login', async () => {
    const { call, fetchImpl } = setup(market, { allowedOrigins: [origin] })
    expect((await call('?ticker=PETR4', { Origin: origin, Authorization: 'Bearer forged' })).status).toBe(401)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it.each(['*', 'http://proj.web.app', 'https://proj.web.app/', 'https://proj.web.app/x', 'null'])('endereço fora do formato é ignorado: %s', async (bad) => {
    const { handler } = setup(market, { allowedOrigins: [bad] })
    expect((await preflight(handler, bad)).status).toBe(403)
  })

  it('sem endereços configurados, ninguém de fora passa', async () => {
    const { handler } = setup()
    expect((await preflight(handler, origin)).status).toBe(403)
  })
})
