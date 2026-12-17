/**
 * Proxy de cotações (Vercel Function).
 *
 * Por que existe: o token da brapi NUNCA deve ir para o navegador. Aqui ele vive só no servidor
 * (BRAPI_TOKEN). Para impedir que terceiros usem nossa cota, exigimos um ID token válido do
 * Firebase Auth e aplicamos limite de requisições por usuário e um limite global de consultas ao provedor.
 * Respostas ficam em cache (cotação: 60 s; histórico: 6 h) para várias pessoas não gastarem a cota com o mesmo ativo.
 * Com QUOTE_REQUIRE_APPCHECK=true e FIREBASE_PROJECT_NUMBER, exige também um token do Firebase App Check
 * (cabeçalho X-Firebase-AppCheck), que só o app aberto no navegador consegue obter.
 *
 * Onde ficam limites e cache: num Redis com API REST (Upstash, ou o "KV" do marketplace da Vercel) quando
 * KV_REST_API_URL/KV_REST_API_TOKEN (ou UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN) estão configurados,
 * valendo para todas as instâncias; sem eles, na memória de cada instância (melhor esforço).
 *
 * Arquivo autocontido de propósito (sem imports locais) para o deploy na Vercel ser previsível.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, type CryptoKey } from 'jose'

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
)

const APPCHECK_JWKS = createRemoteJWKSet(new URL('https://firebaseappcheck.googleapis.com/v1/jwks'))

/** Apenas tickers B3 plausíveis (ex.: PETR4, HGLG11, PETR4F). Bloqueia path traversal/SSRF. */
export const TICKER_RE = /^[A-Z0-9]{4,10}$/

/** Índices com histórico mensal (comparação da carteira). Lista fechada: o símbolo do provedor nunca vem do cliente. */
export const INDEXES: Readonly<Record<string, string>> = { IBOV: '^BVSP' }
/** Períodos aceitos pela brapi. O plano gratuito só cobre 3 meses: acima disso ela recusa e respondemos `plan_limit`. */
export const HISTORY_RANGES: ReadonlySet<string> = new Set(['3mo', '6mo', '1y', '2y', '5y', '10y', 'max'])

/** Valida um ID token do Firebase (assinatura RS256, emissor, audiência e expiração) e devolve o uid. */
export function createFirebaseVerifier(projectId: string, keys: JWTVerifyGetKey | CryptoKey | Uint8Array = GOOGLE_JWKS) {
  return async (idToken: string): Promise<string> => {
    const { payload } = await jwtVerify(idToken, keys as JWTVerifyGetKey, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ['RS256'],
    })
    if (!payload.sub) throw new Error('Token sem sub')
    return payload.sub
  }
}

/**
 * Valida um token do App Check (RS256, emitido para o número do projeto) e devolve o id do app que o pediu.
 * Regras da documentação do Firebase para verificar o token fora do Admin SDK.
 */
export function createAppCheckVerifier(projectNumber: string, keys: JWTVerifyGetKey | CryptoKey | Uint8Array = APPCHECK_JWKS) {
  return async (token: string): Promise<string> => {
    const { payload, protectedHeader } = await jwtVerify(token, keys as JWTVerifyGetKey, {
      issuer: `https://firebaseappcheck.googleapis.com/${projectNumber}`,
      audience: `projects/${projectNumber}`,
      algorithms: ['RS256'],
    })
    if (protectedHeader.typ !== 'JWT') throw new Error('Tipo de token inesperado')
    if (!payload.sub) throw new Error('Token sem sub')
    return payload.sub
  }
}

/** Contadores com expiração e cache de respostas, compartilhados entre instâncias (Redis) ou não (memória). */
export interface SharedStore {
  /** soma 1 ao contador (que expira `ttlSeconds` depois da primeira soma) e devolve o total */
  incr(key: string, ttlSeconds: number): Promise<number>
  get(key: string): Promise<string | null>
  set(key: string, value: string, ttlSeconds: number): Promise<void>
}

/** Na memória da instância: some quando ela é reciclada e não é dividido entre instâncias. */
export function createMemoryStore(now: () => number = Date.now, maxEntries = 5000): SharedStore {
  const data = new Map<string, { value: string | number; expires: number }>()
  const live = (key: string) => {
    const entry = data.get(key)
    if (entry && entry.expires <= now()) { data.delete(key); return undefined }
    return entry
  }
  const prune = () => {
    if (data.size <= maxEntries) return
    const t = now()
    for (const [k, v] of data) if (v.expires <= t) data.delete(k)
    // ainda cheio (muitos usuários ativos no mesmo minuto): descarta os mais antigos
    for (const k of data.keys()) { if (data.size <= maxEntries) break; data.delete(k) }
  }
  return {
    async incr(key, ttlSeconds) {
      const entry = live(key)
      const value = (typeof entry?.value === 'number' ? entry.value : 0) + 1
      data.set(key, { value, expires: entry?.expires ?? now() + ttlSeconds * 1000 })
      prune()
      return value
    },
    async get(key) {
      const value = live(key)?.value
      return typeof value === 'string' ? value : null
    },
    async set(key, value, ttlSeconds) {
      data.set(key, { value, expires: now() + ttlSeconds * 1000 })
      prune()
    },
  }
}

/** Redis pela API REST da Upstash (é a mesma do "KV" da Vercel). Sem SDK: um fetch por operação, com timeout curto. */
export function createRedisRestStore(baseUrl: string, token: string, fetchImpl: typeof fetch = fetch): SharedStore {
  const call = async <T>(body: unknown, path = ''): Promise<T> => {
    const res = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(1500),
    })
    if (!res.ok) throw new Error(`kv_http_${res.status}`)
    return (await res.json()) as T
  }
  return {
    async incr(key, ttlSeconds) {
      // SET NX EX cria o contador já com a expiração; INCR soma. Os dois vão juntos num pipeline.
      const out = await call<{ result?: unknown; error?: string }[]>([['SET', key, '0', 'EX', String(ttlSeconds), 'NX'], ['INCR', key]], '/pipeline')
      const total = out[1]?.result
      if (typeof total !== 'number') throw new Error('kv_bad_reply')
      return total
    },
    async get(key) {
      const out = await call<{ result?: unknown }>(['GET', key])
      return typeof out.result === 'string' ? out.result : null
    },
    async set(key, value, ttlSeconds) {
      await call(['SET', key, value, 'EX', String(ttlSeconds)])
    },
  }
}

export interface QuoteDeps {
  brapiToken?: string
  projectId?: string
  verifyToken?: (idToken: string) => Promise<string>
  /** exige o cabeçalho X-Firebase-AppCheck válido */
  requireAppCheck?: boolean
  /** número do projeto Firebase (não é o id): emissor dos tokens do App Check */
  projectNumber?: string
  verifyAppCheck?: (token: string) => Promise<string>
  fetchImpl?: typeof fetch
  /** requisições permitidas por usuário a cada minuto */
  limitPerMinute?: number
  /** consultas ao provedor por minuto somando todos os usuários (protege a cota da brapi) */
  globalLimitPerMinute?: number
  /** onde ficam contadores e cache; padrão: memória da instância */
  store?: SharedStore
  now?: () => number
}

/** Quanto tempo cada resposta fica em cache no servidor (segundos). */
export const CACHE_TTL = { quote: 60, history: 6 * 3600 } as const

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': status === 200 ? 'private, max-age=30' : 'no-store',
      ...extra,
    },
  })

interface Upstream {
  results?: {
    symbol?: string; longName?: string; shortName?: string; regularMarketPrice?: number; regularMarketChangePercent?: number
    historicalDataPrice?: { date?: number; close?: number }[]
  }[]
}

export function createQuoteHandler(deps: QuoteDeps) {
  const fetchImpl = deps.fetchImpl ?? fetch
  const now = deps.now ?? Date.now
  const limit = deps.limitPerMinute ?? 60
  const globalLimit = deps.globalLimitPerMinute ?? 300
  const store = deps.store ?? createMemoryStore(now)
  // Se o Redis falhar, o app segue funcionando sem limite compartilhado nem cache (e o erro vai para o log).
  const safe = async <T>(op: Promise<T>): Promise<T | undefined> => {
    try { return await op } catch (error) { console.error('[quote] armazenamento indisponível:', error instanceof Error ? error.message : error); return undefined }
  }
  const verify = deps.verifyToken ?? (deps.projectId ? createFirebaseVerifier(deps.projectId) : undefined)
  const verifyAppCheck = deps.verifyAppCheck ?? (deps.projectNumber ? createAppCheckVerifier(deps.projectNumber) : undefined)

  return async function handle(request: Request): Promise<Response> {
    if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET' })

    // 1) autenticação
    const bearer = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
    if (!bearer) return json({ error: 'unauthorized' }, 401)
    if (!verify || !deps.brapiToken) {
      console.error('[quote] servidor sem BRAPI_TOKEN ou FIREBASE_PROJECT_ID configurados')
      return json({ error: 'server_misconfigured' }, 500)
    }
    let uid: string
    try { uid = await verify(bearer) } catch { return json({ error: 'unauthorized' }, 401) }
    if (deps.requireAppCheck) {
      if (!verifyAppCheck) {
        console.error('[quote] QUOTE_REQUIRE_APPCHECK ligado sem FIREBASE_PROJECT_NUMBER')
        return json({ error: 'server_misconfigured' }, 500)
      }
      const appCheckToken = request.headers.get('x-firebase-appcheck')
      if (!appCheckToken) return json({ error: 'app_check_required' }, 401)
      try { await verifyAppCheck(appCheckToken) } catch { return json({ error: 'app_check_required' }, 401) }
    }

    // 2) validação de entrada: cotação de um ativo (?ticker=) ou histórico mensal de um índice (?index=&range=)
    const params = new URL(request.url).searchParams
    const index = params.get('index')
    let upstreamUrl: string
    let ticker = ''
    if (index !== null) {
      const symbol = INDEXES[index.trim().toUpperCase()]
      const range = params.get('range') ?? ''
      if (!symbol || !HISTORY_RANGES.has(range)) return json({ error: 'invalid_index' }, 400)
      upstreamUrl = `https://brapi.dev/api/quote/${encodeURIComponent(symbol)}?range=${range}&interval=1mo`
    } else {
      ticker = params.get('ticker')?.trim().toUpperCase() ?? ''
      if (!TICKER_RE.test(ticker)) return json({ error: 'invalid_ticker' }, 400)
      upstreamUrl = `https://brapi.dev/api/quote/${encodeURIComponent(ticker)}`
    }

    // 3) limite por usuário (janela de um minuto)
    const minute = Math.floor(now() / 60_000)
    const mine = await safe(store.incr(`quote:rl:u:${uid}:${minute}`, 60))
    if (mine !== undefined && mine > limit) return json({ error: 'rate_limited' }, 429, { 'Retry-After': '60' })

    // 4) cache: o mesmo ativo pedido por várias pessoas só vai ao provedor uma vez por período
    const cacheKey = index !== null ? `quote:h:${index.trim().toUpperCase()}:${params.get('range')}` : `quote:q:${ticker}`
    const ttl = index !== null ? CACHE_TTL.history : CACHE_TTL.quote
    const browserCache: Record<string, string> = index !== null ? { 'Cache-Control': 'private, max-age=3600' } : {}
    const cached = await safe(store.get(cacheKey))
    if (cached) return json(JSON.parse(cached), 200, { ...browserCache, 'X-Cache': 'HIT' })
    const respond = async (body: unknown) => {
      await safe(store.set(cacheKey, JSON.stringify(body), ttl))
      return json(body, 200, { ...browserCache, 'X-Cache': 'MISS' })
    }

    // 5) limite global de consultas ao provedor (todas as pessoas juntas)
    const all = await safe(store.incr(`quote:rl:g:${minute}`, 60))
    if (all !== undefined && all > globalLimit) return json({ error: 'rate_limited' }, 429, { 'Retry-After': '60' })

    // 6) consulta ao provedor (token só aqui, com timeout)
    let upstream: Response
    try {
      upstream = await fetchImpl(upstreamUrl, {
        headers: { Authorization: `Bearer ${deps.brapiToken}` },
        signal: AbortSignal.timeout(8000),
      })
    } catch {
      return json({ error: 'upstream_unavailable' }, 502)
    }
    if (upstream.status === 404) return json({ error: 'not_found' }, 404)
    // período de histórico fora do plano contratado na brapi
    if (index !== null && [400, 401, 402, 403].includes(upstream.status)) return json({ error: 'plan_limit' }, 403)
    if (upstream.status === 429) return json({ error: 'upstream_rate_limited' }, 429, { 'Retry-After': '60' })
    if (!upstream.ok) return json({ error: 'upstream_error' }, 502)

    let data: Upstream
    try { data = (await upstream.json()) as Upstream } catch { return json({ error: 'upstream_error' }, 502) }
    const r = data.results?.[0]
    if (index !== null) {
      const points = (r?.historicalDataPrice ?? [])
        .filter((p): p is { date: number; close: number } => typeof p.date === 'number' && Number.isFinite(p.date) && typeof p.close === 'number' && Number.isFinite(p.close) && p.close > 0)
        .map((p) => ({ date: new Date(p.date * 1000).toISOString().slice(0, 10), close: p.close }))
        .sort((a, b) => a.date.localeCompare(b.date))
      if (points.length === 0) return json({ error: 'not_found' }, 404)
      // histórico muda uma vez por dia: cache maior que o da cotação (no servidor e no navegador)
      return respond({ symbol: index.trim().toUpperCase(), points })
    }
    if (!r || typeof r.regularMarketPrice !== 'number') return json({ error: 'not_found' }, 404)

    // 7) resposta mínima: só o que a UI usa (nada do provedor vaza)
    return respond({
      symbol: r.symbol ?? ticker,
      name: r.longName ?? r.shortName ?? ticker,
      price: r.regularMarketPrice,
      changePct: r.regularMarketChangePercent ?? 0,
    })
  }
}

// --- entrada da Vercel (Web Standard handler) ---
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const kvUrl = env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL
const kvToken = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN
const handler = createQuoteHandler({
  brapiToken: env.BRAPI_TOKEN,
  projectId: env.FIREBASE_PROJECT_ID ?? env.VITE_FIREBASE_PROJECT_ID,
  store: kvUrl && kvToken ? createRedisRestStore(kvUrl, kvToken) : undefined,
  globalLimitPerMinute: Number(env.QUOTE_GLOBAL_LIMIT_PER_MINUTE) || undefined,
  requireAppCheck: env.QUOTE_REQUIRE_APPCHECK === 'true',
  projectNumber: env.FIREBASE_PROJECT_NUMBER,
})

export function GET(request: Request) { return handler(request) }
export function POST() { return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET' }) }
