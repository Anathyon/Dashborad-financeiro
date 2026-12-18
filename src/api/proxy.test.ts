import { generateKeyPair, SignJWT, type CryptoKey } from 'jose'
import { CACHE_TTL, createAppCheckVerifier, createFirebaseVerifier, createMemoryStore, createQuoteHandler, createRedisRestStore, HISTORY_RANGES, TICKER_RE, type SharedStore } from '../../api/quote'

const PROJECT = 'proj-test'
/** Quarta-feira, 12h em Brasília: pregão aberto (o cache das cotações dura 15 min só com o pregão aberto). */
const OPEN = Date.UTC(2026, 11, 16, 15, 0, 0)
const upstreamOk = () => new Response(JSON.stringify({
  results: [{ symbol: 'PETR4', longName: 'Petrobras', regularMarketPrice: 41.2, regularMarketChangePercent: -1.3, marketCap: 123, secretField: 'x' }],
}))

function setup(over: Partial<Parameters<typeof createQuoteHandler>[0]> = {}) {
  const fetchImpl = vi.fn(async () => upstreamOk())
  // listQuotes: false = a consulta individual (a que gasta a cota); o retrato do mercado tem testes próprios
  const handler = createQuoteHandler({
    brapiToken: 'SERVER_SECRET', projectId: PROJECT, verifyToken: async (t) => { if (t !== 'good') throw new Error('bad'); return 'uid-1' },
    fetchImpl: fetchImpl as unknown as typeof fetch, sleep: async () => {}, listQuotes: false, ...over,
  })
  const call = (qs = '?ticker=PETR4', init: RequestInit = { headers: { Authorization: 'Bearer good' } }) =>
    handler(new Request(`https://app.test/api/quote${qs}`, init))
  return { call, fetchImpl, handler }
}

describe('proxy /api/quote', () => {
  it('devolve apenas os campos esperados e nunca expõe o token', async () => {
    const { call, fetchImpl } = setup()
    const res = await call()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({ symbol: 'PETR4', name: 'Petrobras', price: 41.2, changePct: -1.3, marketCap: 123 })
    expect(JSON.stringify(body)).not.toContain('SERVER_SECRET')
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://brapi.dev/api/quote/PETR4')
    expect(init.headers).toEqual({ Authorization: 'Bearer SERVER_SECRET' })
  })

  it('exige autenticação e não chama o provedor sem ela', async () => {
    const { call, fetchImpl } = setup()
    expect((await call('?ticker=PETR4', {})).status).toBe(401)
    expect((await call('?ticker=PETR4', { headers: { Authorization: 'Bearer forged' } })).status).toBe(401)
    expect((await call('?ticker=PETR4', { headers: { Authorization: 'Basic abc' } })).status).toBe(401)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it.each(['', '?ticker=', '?ticker=../admin', '?ticker=PETR4/../../x', '?ticker=PE', '?ticker=A%20B', '?ticker=PETR4%3Fx%3D1', '?ticker=ABCDEFGHIJK'])(
    'rejeita ticker inválido %s (anti path traversal/SSRF)', async (qs) => {
      const { call, fetchImpl } = setup()
      expect((await call(qs)).status).toBe(400)
      expect(fetchImpl).not.toHaveBeenCalled()
    })

  it('normaliza ticker em minúsculas', async () => {
    const { call, fetchImpl } = setup()
    expect((await call('?ticker=petr4')).status).toBe(200)
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toContain('/PETR4')
  })

  it('só aceita GET', async () => {
    const { handler } = setup()
    const res = await handler(new Request('https://app.test/api/quote?ticker=PETR4', { method: 'POST', headers: { Authorization: 'Bearer good' } }))
    expect(res.status).toBe(405)
  })

  it('limita requisições por usuário', async () => {
    const { call } = setup({ limitPerMinute: 2, now: () => 1000 })
    expect((await call()).status).toBe(200)
    expect((await call()).status).toBe(200)
    const blocked = await call()
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('Retry-After')).toBe('60')
  })

  it('traduz erros do provedor sem vazar detalhes', async () => {
    for (const [status, expected] of [[404, 404], [429, 429], [500, 502], [401, 502]] as const) {
      const { call } = setup({ fetchImpl: (async () => new Response('{"secret":"leak"}', { status })) as unknown as typeof fetch })
      const res = await call()
      expect(res.status).toBe(expected)
      expect(await res.text()).not.toContain('leak')
    }
  })

  it('consulta recusada por concorrência (429 da brapi) é repetida depois de uma espera', async () => {
    const waits: number[] = []
    const replies = [new Response('', { status: 429 }), upstreamOk()]
    const fetchImpl = vi.fn(async () => replies.shift()!)
    const { call } = setup({ fetchImpl: fetchImpl as unknown as typeof fetch, sleep: async (ms) => { waits.push(ms) } })
    expect((await call()).status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(waits).toEqual([500])
  })

  it('desiste depois de duas novas tentativas e responde 429', async () => {
    const waits: number[] = []
    const fetchImpl = vi.fn(async () => new Response('', { status: 429 }))
    const { call } = setup({ fetchImpl: fetchImpl as unknown as typeof fetch, sleep: async (ms) => { waits.push(ms) } })
    const res = await call()
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'upstream_rate_limited' })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(waits).toEqual([500, 1500])
  })

  it('uma consulta ao provedor por vez (a brapi atende uma por token)', async () => {
    let running = 0
    let peak = 0
    const fetchImpl = vi.fn(async () => {
      running++
      peak = Math.max(peak, running)
      await new Promise((r) => setTimeout(r, 5))
      running--
      return upstreamOk()
    })
    const { call } = setup({ fetchImpl: fetchImpl as unknown as typeof fetch })
    const results = await Promise.all(['PETR4', 'VALE3', 'ITUB4'].map((t) => call(`?ticker=${t}`)))
    expect(results.map((r) => r.status)).toEqual([200, 200, 200])
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(peak).toBe(1)
  })

  it('uma falha não trava a fila das próximas consultas', async () => {
    const replies = [() => { throw new TypeError('boom') }, () => upstreamOk()]
    const { call } = setup({ fetchImpl: vi.fn(async () => replies.shift()!()) as unknown as typeof fetch })
    const [a, b] = await Promise.all([call('?ticker=PETR4'), call('?ticker=VALE3')])
    expect([a.status, b.status]).toEqual([502, 200])
  })

  it('falha de rede no provedor vira 502', async () => {
    const { call } = setup({ fetchImpl: (async () => { throw new TypeError('boom') }) as unknown as typeof fetch })
    expect((await call()).status).toBe(502)
  })

  it('servidor sem token configurado responde 500 genérico', async () => {
    const { call } = setup({ brapiToken: undefined })
    const res = await call()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'server_misconfigured' })
  })

  it('TICKER_RE aceita ativos reais', () => {
    for (const t of ['PETR4', 'HGLG11', 'PETR4F', 'BBAS3']) expect(TICKER_RE.test(t)).toBe(true)
  })
})

describe('proxy /api/quote: cache e limite global', () => {
  it('a mesma cotação pedida de novo vem do cache até expirar (vale entre usuários)', async () => {
    let t = OPEN
    const store = createMemoryStore(() => t)
    const fetchImpl = vi.fn(async () => upstreamOk())
    const make = (uid: string) => createQuoteHandler({ brapiToken: 'S', projectId: PROJECT, verifyToken: async () => uid, fetchImpl: fetchImpl as unknown as typeof fetch, store, now: () => t, listQuotes: false })
    const ask = (h: ReturnType<typeof make>) => h(new Request('https://app.test/api/quote?ticker=PETR4', { headers: { Authorization: 'Bearer x' } }))

    const first = await ask(make('ana'))
    expect(first.headers.get('X-Cache')).toBe('MISS')
    const second = await ask(make('bia'))
    expect(second.headers.get('X-Cache')).toBe('HIT')
    expect(await second.json()).toEqual(await first.json())
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    t += CACHE_TTL.quote * 1000 + 1
    expect((await ask(make('ana'))).headers.get('X-Cache')).toBe('MISS')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('limite global conta só o que vai ao provedor: o que está em cache continua respondendo', async () => {
    const { call, fetchImpl } = setup({ globalLimitPerMinute: 2, limitPerMinute: 100, now: () => 0 })
    expect((await call('?ticker=PETR4')).status).toBe(200)
    expect((await call('?ticker=VALE3')).status).toBe(200)
    const blocked = await call('?ticker=ITUB4')
    expect(blocked.status).toBe(429)
    expect(await blocked.json()).toEqual({ error: 'rate_limited' })
    expect((await call('?ticker=PETR4')).status).toBe(200) // do cache
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('erro do provedor não entra no cache', async () => {
    const upstream = vi.fn<() => Promise<Response>>().mockResolvedValueOnce(new Response('{}', { status: 500 })).mockResolvedValueOnce(upstreamOk())
    const { call } = setup({ fetchImpl: upstream as unknown as typeof fetch })
    expect((await call()).status).toBe(502)
    const ok = await call()
    expect(ok.status).toBe(200)
    expect(ok.headers.get('X-Cache')).toBe('MISS')
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it('com o armazenamento fora do ar, responde normalmente (sem limite compartilhado nem cache)', async () => {
    const broken: SharedStore = { incr: async () => { throw new Error('down') }, get: async () => { throw new Error('down') }, set: async () => { throw new Error('down') } }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { call, fetchImpl } = setup({ store: broken })
    expect((await call()).status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('memória: contador expira com a janela e o tamanho é limitado', async () => {
    let t = 0
    const store = createMemoryStore(() => t, 3)
    expect(await store.incr('a', 60)).toBe(1)
    expect(await store.incr('a', 60)).toBe(2)
    t = 60_000
    expect(await store.incr('a', 60)).toBe(1)
    for (const k of ['b', 'c', 'd', 'e']) await store.set(k, 'v', 600)
    expect(await store.get('e')).toBe('v')
    expect(await store.get('b')).toBeNull() // descartado para caber no limite
  })
})

describe('createRedisRestStore (Upstash / KV da Vercel)', () => {
  function kv(replies: unknown[]) {
    const calls: { url: string; body: unknown; auth: string | null }[] = []
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)), auth: new Headers(init.headers).get('authorization') })
      return new Response(JSON.stringify(replies.shift()))
    })
    return { store: createRedisRestStore('https://kv.test/', 'KV_TOKEN', fetchImpl as unknown as typeof fetch), calls }
  }

  it('incr cria o contador com expiração e soma num pipeline', async () => {
    const { store, calls } = kv([[{ result: 'OK' }, { result: 3 }]])
    expect(await store.incr('rl:x', 60)).toBe(3)
    expect(calls).toEqual([{ url: 'https://kv.test/pipeline', body: [['SET', 'rl:x', '0', 'EX', '60', 'NX'], ['INCR', 'rl:x']], auth: 'Bearer KV_TOKEN' }])
  })

  it('get e set com expiração', async () => {
    const { store, calls } = kv([{ result: '{"a":1}' }, { result: null }, { result: 'OK' }])
    expect(await store.get('k')).toBe('{"a":1}')
    expect(await store.get('k2')).toBeNull()
    await store.set('k', 'v', 60)
    expect(calls.map((c) => [c.url, c.body])).toEqual([
      ['https://kv.test', ['GET', 'k']],
      ['https://kv.test', ['GET', 'k2']],
      ['https://kv.test', ['SET', 'k', 'v', 'EX', '60']],
    ])
  })

  it('resposta inesperada ou HTTP de erro vira exceção (o proxy segue sem o armazenamento)', async () => {
    await expect(kv([[{ result: 'OK' }, { error: 'WRONGTYPE' }]]).store.incr('k', 60)).rejects.toThrow('kv_bad_reply')
    const failing = createRedisRestStore('https://kv.test', 't', (async () => new Response('x', { status: 401 })) as unknown as typeof fetch)
    await expect(failing.get('k')).rejects.toThrow('kv_http_401')
  })
})

describe('proxy /api/quote?index= (histórico mensal do Ibovespa)', () => {
  const history = () => new Response(JSON.stringify({ results: [{ symbol: '^BVSP', historicalDataPrice: [
    { date: Date.UTC(2026, 10, 3) / 1000, close: 150_000, volume: 1 },
    { date: Date.UTC(2026, 9, 1) / 1000, close: 140_000 },
    { date: Date.UTC(2026, 11, 1) / 1000, close: null },
    { date: 'x', close: 1 },
  ] }] }))

  it('mapeia o índice para o símbolo do provedor e devolve só data e fechamento, em ordem', async () => {
    const fetchImpl = vi.fn(async () => history())
    const { call } = setup({ fetchImpl: fetchImpl as unknown as typeof fetch })
    const res = await call('?index=ibov&range=1y')
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, max-age=3600')
    expect(await res.json()).toEqual({ symbol: 'IBOV', points: [{ date: '2026-10-01', close: 140_000 }, { date: '2026-11-03', close: 150_000 }] })
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe('https://brapi.dev/api/quote/%5EBVSP?range=1y&interval=1mo')
  })

  it.each(['?index=SPX&range=1y', '?index=IBOV', '?index=IBOV&range=99y', '?index=IBOV&range=1y%26token%3Dx', '?index=../x&range=1y'])(
    'rejeita índice ou período fora da lista %s', async (qs) => {
      const { call, fetchImpl } = setup()
      expect((await call(qs)).status).toBe(400)
      expect(fetchImpl).not.toHaveBeenCalled()
    })

  it('período além do plano da brapi vira plan_limit (a tela explica)', async () => {
    const { call } = setup({ fetchImpl: vi.fn(async () => new Response('{"error":true}', { status: 400 })) as unknown as typeof fetch })
    const res = await call('?index=IBOV&range=5y')
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'plan_limit' })
  })

  it('histórico sem nenhum ponto válido vira 404', async () => {
    const { call } = setup({ fetchImpl: vi.fn(async () => new Response(JSON.stringify({ results: [{ historicalDataPrice: [] }] }))) as unknown as typeof fetch })
    expect((await call('?index=IBOV&range=3mo')).status).toBe(404)
  })

  it('exige autenticação também no histórico', async () => {
    const { call, fetchImpl } = setup()
    expect((await call('?index=IBOV&range=1y', {})).status).toBe(401)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('os períodos aceitos são os da brapi', () => {
    expect([...HISTORY_RANGES]).toEqual(['3mo', '6mo', '1y', '2y', '5y', '10y', 'max'])
  })
})

describe('App Check no proxy', () => {
  const withAppCheck = (token?: string): RequestInit => ({ headers: token ? { Authorization: 'Bearer good', 'X-Firebase-AppCheck': token } : { Authorization: 'Bearer good' } })
  const verifyAppCheck = async (t: string) => { if (t !== 'ac-ok') throw new Error('bad'); return 'app-id' }

  it('desligado: ignora o cabeçalho (o app funciona sem App Check configurado)', async () => {
    const { call } = setup({ verifyAppCheck })
    expect((await call('?ticker=PETR4', withAppCheck())).status).toBe(200)
    expect((await call('?ticker=PETR4', withAppCheck('qualquer'))).status).toBe(200)
  })

  it('exigido: sem token ou com token inválido responde 401 e não chama o provedor', async () => {
    const { call, fetchImpl } = setup({ requireAppCheck: true, verifyAppCheck })
    for (const token of [undefined, 'forjado']) {
      const res = await call('?ticker=PETR4', withAppCheck(token))
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ error: 'app_check_required' })
    }
    expect(fetchImpl).not.toHaveBeenCalled()
    expect((await call('?ticker=PETR4', withAppCheck('ac-ok'))).status).toBe(200)
  })

  it('exigido sem o número do projeto: erro de configuração, nunca libera', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { call, fetchImpl } = setup({ requireAppCheck: true })
    expect((await call('?ticker=PETR4', withAppCheck('ac-ok'))).status).toBe(500)
    expect(fetchImpl).not.toHaveBeenCalled()
    error.mockRestore()
  })

  it('o ID token continua obrigatório mesmo com App Check válido', async () => {
    const { call } = setup({ requireAppCheck: true, verifyAppCheck })
    expect((await call('?ticker=PETR4', { headers: { 'X-Firebase-AppCheck': 'ac-ok' } })).status).toBe(401)
  })
})

describe('createAppCheckVerifier', () => {
  const NUMBER = '123456789012'
  let privateKey: CryptoKey, publicKey: CryptoKey
  beforeAll(async () => { ({ privateKey, publicKey } = await generateKeyPair('RS256')) })

  const sign = (over: { iss?: string; aud?: string[]; typ?: string; sub?: string; exp?: number | string } = {}, key = () => privateKey) => {
    let jwt = new SignJWT({}).setProtectedHeader({ alg: 'RS256', typ: over.typ ?? 'JWT' }).setIssuedAt()
      .setIssuer(over.iss ?? `https://firebaseappcheck.googleapis.com/${NUMBER}`)
      .setAudience(over.aud ?? [`projects/${NUMBER}`, `projects/${PROJECT}`])
      .setExpirationTime(over.exp ?? '1h')
    if (over.sub !== '') jwt = jwt.setSubject(over.sub ?? '1:123456789012:web:abc')
    return jwt.sign(key())
  }

  it('aceita o token do projeto e devolve o id do app', async () => {
    await expect(createAppCheckVerifier(NUMBER, publicKey)(await sign())).resolves.toBe('1:123456789012:web:abc')
  })
  it('rejeita emissor, audiência, tipo, expiração, chave e sub inválidos', async () => {
    const v = createAppCheckVerifier(NUMBER, publicKey)
    await expect(v(await sign({ iss: 'https://firebaseappcheck.googleapis.com/999' }))).rejects.toThrow()
    await expect(v(await sign({ aud: ['projects/999'] }))).rejects.toThrow()
    await expect(v(await sign({ typ: 'at+jwt' }))).rejects.toThrow()
    await expect(v(await sign({ exp: Math.floor(Date.now() / 1000) - 60 }))).rejects.toThrow()
    await expect(v(await sign({ sub: '' }))).rejects.toThrow()
    const other = await generateKeyPair('RS256')
    await expect(v(await sign({}, () => other.privateKey))).rejects.toThrow()
  })
})

describe('createFirebaseVerifier', () => {
  let privateKey: CryptoKey, publicKey: CryptoKey
  beforeAll(async () => { ({ privateKey, publicKey } = await generateKeyPair('RS256')) })

  const sign = (claims: { iss?: string; aud?: string; exp?: string | number; sub?: string }, key = () => privateKey) => {
    let jwt = new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).setIssuedAt()
      .setIssuer(claims.iss ?? `https://securetoken.google.com/${PROJECT}`).setAudience(claims.aud ?? PROJECT)
      .setExpirationTime(claims.exp ?? '1h')
    if (claims.sub !== undefined ? claims.sub : 'user-42') jwt = jwt.setSubject(claims.sub ?? 'user-42')
    return jwt.sign(key())
  }

  it('aceita token válido e devolve o uid', async () => {
    await expect(createFirebaseVerifier(PROJECT, publicKey)(await sign({}))).resolves.toBe('user-42')
  })
  it('rejeita audiência, emissor e expiração inválidos', async () => {
    const v = createFirebaseVerifier(PROJECT, publicKey)
    await expect(v(await sign({ aud: 'outro-projeto' }))).rejects.toThrow()
    await expect(v(await sign({ iss: 'https://evil.example' }))).rejects.toThrow()
    await expect(v(await sign({ exp: Math.floor(Date.now() / 1000) - 60 }))).rejects.toThrow()
  })
  it('rejeita token assinado com outra chave e token sem sub', async () => {
    const v = createFirebaseVerifier(PROJECT, publicKey)
    const other = await generateKeyPair('RS256')
    await expect(v(await sign({}, () => other.privateKey))).rejects.toThrow()
    await expect(v(await sign({ sub: '' }))).rejects.toThrow()
  })
  it('rejeita alg none / token malformado', async () => {
    const v = createFirebaseVerifier(PROJECT, publicKey)
    const none = `${btoa('{"alg":"none"}')}.${btoa('{"sub":"x"}')}.`
    await expect(v(none)).rejects.toThrow()
    await expect(v('lixo')).rejects.toThrow()
  })
})

