import { fetchJson, friendlyError, HttpError, shouldRetry } from './http'

const mockFetch = (impl: () => Promise<unknown>) => vi.stubGlobal('fetch', vi.fn(impl))
const response = (body: unknown, init: { ok?: boolean; status?: number } = {}) =>
  ({ ok: init.ok ?? true, status: init.status ?? 200, json: async () => body }) as Response

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('fetchJson', () => {
  it('retorna o JSON em caso de sucesso', async () => {
    mockFetch(async () => response({ a: 1 }))
    await expect(fetchJson('/x')).resolves.toEqual({ a: 1 })
  })
  it('repassa headers', async () => {
    const f = vi.fn(async () => response({}))
    vi.stubGlobal('fetch', f)
    await fetchJson('/x', { headers: { Authorization: 'Bearer t' } })
    expect(f).toHaveBeenCalledWith('/x', expect.objectContaining({ headers: { Authorization: 'Bearer t' } }))
  })
  it('classifica erro HTTP com status', async () => {
    mockFetch(async () => response({}, { ok: false, status: 429 }))
    await expect(fetchJson('/x')).rejects.toMatchObject({ kind: 'http', status: 429 })
  })
  it('guarda o código de erro mandado pelo serviço', async () => {
    mockFetch(async () => new Response(JSON.stringify({ error: 'daily_limit' }), { status: 429, headers: { 'Content-Type': 'application/json' } }))
    await expect(fetchJson('/x')).rejects.toMatchObject({ kind: 'http', status: 429, code: 'daily_limit' })
  })
  it('ignora corpo de erro que não é um código simples', async () => {
    mockFetch(async () => new Response('<html>erro</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }))
    await expect(fetchJson('/x')).rejects.toMatchObject({ status: 502, code: undefined })
    mockFetch(async () => new Response(JSON.stringify({ error: '<script>' }), { status: 400, headers: { 'Content-Type': 'application/json' } }))
    await expect(fetchJson('/x')).rejects.toMatchObject({ status: 400, code: undefined })
  })
  it('classifica timeout (AbortError)', async () => {
    mockFetch(async () => { throw Object.assign(new Error('abort'), { name: 'AbortError' }) })
    await expect(fetchJson('/x')).rejects.toMatchObject({ kind: 'timeout' })
  })
  it('classifica falha de rede', async () => {
    mockFetch(async () => { throw new TypeError('Failed to fetch') })
    await expect(fetchJson('/x')).rejects.toMatchObject({ kind: 'network' })
  })
  it('classifica JSON inválido', async () => {
    mockFetch(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError() } }) as unknown as Response)
    await expect(fetchJson('/x')).rejects.toMatchObject({ kind: 'parse' })
  })
  it('não chama a rede quando está offline', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await expect(fetchJson('/x')).rejects.toMatchObject({ kind: 'offline' })
    expect(f).not.toHaveBeenCalled()
  })
})

describe('friendlyError', () => {
  it.each([
    [new HttpError('offline', ''), 'sem conexão'],
    [new HttpError('timeout', ''), 'demorou'],
    [new HttpError('symbol', ''), 'Código de ativo inválido'],
    [new HttpError('http', '', 401), 'não autorizado'],
    [new HttpError('http', '', 404), 'Não encontramos'],
    [new HttpError('http', '', 429), 'Limite'],
    [new HttpError('http', '', 503), 'instável'],
    [new HttpError('http', '', 403, 'plan_limit'), 'fora do plano'],
    [new HttpError('http', '', 429, 'daily_limit'), 'limite de consultas de hoje'],
    [new Error('qualquer'), 'Algo deu errado'],
  ])('mensagem para %#', (err, text) => {
    expect(friendlyError(err).title).toContain(text)
  })
  it('um 400 qualquer não é tratado como código de ativo inválido (só o proxy de cotações usa esse aviso)', () => {
    expect(friendlyError(new HttpError('http', '', 400)).title).toBe('Algo deu errado')
  })
})

describe('shouldRetry', () => {
  it('não repete erros definitivos', () => {
    for (const status of [400, 401, 403, 404, 429]) expect(shouldRetry(0, new HttpError('http', '', status))).toBe(false)
    expect(shouldRetry(0, new HttpError('offline', ''))).toBe(false)
    expect(shouldRetry(0, new HttpError('symbol', ''))).toBe(false)
  })
  it('repete falhas transitórias até 2 vezes', () => {
    const e = new HttpError('http', '', 503)
    expect(shouldRetry(0, e)).toBe(true)
    expect(shouldRetry(1, e)).toBe(true)
    expect(shouldRetry(2, e)).toBe(false)
  })
})
