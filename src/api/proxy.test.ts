import { generateKeyPair, SignJWT, type CryptoKey } from 'jose'
import { createFirebaseVerifier, createQuoteHandler, TICKER_RE } from '../../api/quote'

const PROJECT = 'proj-test'
const upstreamOk = () => new Response(JSON.stringify({
  results: [{ symbol: 'PETR4', longName: 'Petrobras', regularMarketPrice: 41.2, regularMarketChangePercent: -1.3, marketCap: 123, secretField: 'x' }],
}))

function setup(over: Partial<Parameters<typeof createQuoteHandler>[0]> = {}) {
  const fetchImpl = vi.fn(async () => upstreamOk())
  const handler = createQuoteHandler({
    brapiToken: 'SERVER_SECRET', projectId: PROJECT, verifyToken: async (t) => { if (t !== 'good') throw new Error('bad'); return 'uid-1' },
    fetchImpl: fetchImpl as unknown as typeof fetch, ...over,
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
    expect(body).toEqual({ symbol: 'PETR4', name: 'Petrobras', price: 41.2, changePct: -1.3 })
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

