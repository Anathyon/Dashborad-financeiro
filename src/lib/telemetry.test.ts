import { buildEvent, envelope, initTelemetry, parseDsn, parseStack, reportError, resetTelemetryForTests, scrub } from './telemetry'

const ctx = { origin: 'https://prumo.exemplo', path: '/investimentos', userAgent: 'UA', release: 'abc1234', environment: 'production', source: 'teste' }

describe('parseDsn', () => {
  it('lê o DSN do Sentry e recusa o que não é um', () => {
    expect(parseDsn('https://chave123@o99.ingest.us.sentry.io/4501')).toEqual({ key: 'chave123', host: 'o99.ingest.us.sentry.io', projectId: '4501', protocol: 'https:' })
    for (const bad of [undefined, '', 'qualquer coisa', 'https://o1.ingest.sentry.io/1', 'https://k@o1.ingest.sentry.io/', 'ftp://k@h/1']) expect(parseDsn(bad)).toBeUndefined()
  })
})

describe('scrub', () => {
  it('apaga e-mails, tokens e números longos da mensagem', () => {
    expect(scrub('Falhou para maria.silva+x@exemplo.com.br')).toBe('Falhou para [e-mail]')
    expect(scrub('token eyJhbGciOiJSUzI1NiIsImtpZCI6IjEifQabcdef inválido')).toBe('token [token] inválido')
    expect(scrub('conta 12345678 sem saldo')).toBe('conta [número] sem saldo')
    expect(scrub('Cannot read properties of undefined')).toBe('Cannot read properties of undefined')
    // uid e ids de documento do Firebase (mensagens do Firestore trazem o caminho)
    expect(scrub('No document to update: projects/p/databases/(default)/documents/users/Ab3dEf6hIj9kLm2nOp5qRs8tUv1w/accounts/x7Yz0aB3cD6eF9gH2iJ5'))
      .toBe('No document to update: projects/p/databases/(default)/documents/users/[id]/accounts/[id]')
    expect(scrub('households/casa-da-familia/transactions/abc')).toBe('households/[id]/transactions/abc')
    // códigos de erro longos sem números continuam legíveis
    expect(scrub('Firebase: Error (auth/requires-recent-login).')).toBe('Firebase: Error (auth/requires-recent-login).')
    expect(scrub('erro '.repeat(200))).toHaveLength(500)
  })
})

describe('parseStack', () => {
  it('Chrome: do mais antigo ao mais recente, caminhos do app relativos', () => {
    const stack = [
      'TypeError: x is undefined',
      '    at total (https://prumo.exemplo/assets/App-abc.js:10:20)',
      '    at https://prumo.exemplo/assets/react-1.js?v=2:5:6',
      '    at Object.run (https://cdn.externo.com/lib.js:1:1)',
    ].join('\n')
    expect(parseStack(stack, ctx.origin)).toEqual([
      { filename: 'https://cdn.externo.com/lib.js', function: 'Object.run', lineno: 1, colno: 1, in_app: false },
      { filename: '/assets/react-1.js', function: '?', lineno: 5, colno: 6, in_app: true },
      { filename: '/assets/App-abc.js', function: 'total', lineno: 10, colno: 20, in_app: true },
    ])
  })
  it('Firefox/Safari', () => {
    expect(parseStack('total@https://prumo.exemplo/assets/App.js:3:4\n@https://prumo.exemplo/assets/x.js:1:2', ctx.origin)).toEqual([
      { filename: '/assets/x.js', function: '?', lineno: 1, colno: 2, in_app: true },
      { filename: '/assets/App.js', function: 'total', lineno: 3, colno: 4, in_app: true },
    ])
    expect(parseStack(undefined, ctx.origin)).toEqual([])
  })
})

describe('buildEvent / envelope', () => {
  it('leva só o necessário: tipo, mensagem limpa, pilha, caminho sem parâmetros e versão', () => {
    const event = buildEvent(new RangeError('Falhou para ana@x.com'), ctx)
    expect(event).toMatchObject({
      platform: 'javascript', level: 'error', release: 'prumo@abc1234', environment: 'production',
      request: { url: 'https://prumo.exemplo/investimentos', headers: { 'User-Agent': 'UA' } },
      exception: { values: [{ type: 'RangeError', value: 'Falhou para [e-mail]' }] },
    })
    expect(event.event_id).toMatch(/^[0-9a-f]{32}$/)
    expect(JSON.stringify(event)).not.toMatch(/ana@x\.com|"uid"|"user":|"email"/i)
    expect(buildEvent('texto solto', ctx).exception.values[0]).toMatchObject({ type: 'Error', value: 'texto solto' })
  })

  it('envelope no endpoint do projeto, com a chave pública na URL', () => {
    const dsn = parseDsn('https://pub@o1.ingest.sentry.io/42')!
    const event = buildEvent(new Error('x'), ctx)
    const { url, body } = envelope(dsn, event)
    expect(url).toBe('https://o1.ingest.sentry.io/api/42/envelope/?sentry_key=pub&sentry_version=7')
    const [header, item, payload] = body.split('\n').map((l) => JSON.parse(l))
    expect(header.event_id).toBe(event.event_id)
    expect(item).toEqual({ type: 'event' })
    expect(payload.exception.values[0].value).toBe('x')
  })
})

describe('reportError', () => {
  const fetchMock = vi.fn(async () => new Response(null, { status: 200 }))
  beforeEach(() => {
    resetTelemetryForTests()
    fetchMock.mockClear()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sem DSN não envia nada', () => {
    initTelemetry({})
    reportError(new Error('x'))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('com DSN envia uma vez cada erro e no máximo 10 por página', () => {
    initTelemetry({ VITE_SENTRY_DSN: 'https://pub@o1.ingest.sentry.io/42' })
    reportError(new Error('igual'))
    reportError(new Error('igual'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/api/42/envelope/')
    expect(init).toMatchObject({ method: 'POST', keepalive: true })
    for (let i = 0; i < 20; i++) reportError(new Error(`erro ${i}`))
    expect(fetchMock).toHaveBeenCalledTimes(10)
  })
})
