/**
 * Proxy de cotações (Vercel Function).
 *
 * Por que existe: o token da brapi NUNCA deve ir para o navegador. Aqui ele vive só no servidor
 * (BRAPI_TOKEN). Para impedir que terceiros usem nossa cota, exigimos um ID token válido do
 * Firebase Auth e aplicamos limite de requisições por usuário.
 *
 * Arquivo autocontido de propósito (sem imports locais) para o deploy na Vercel ser previsível.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, type CryptoKey } from 'jose'

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
)

/** Apenas tickers B3 plausíveis (ex.: PETR4, HGLG11, PETR4F). Bloqueia path traversal/SSRF. */
export const TICKER_RE = /^[A-Z0-9]{4,10}$/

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

export interface QuoteDeps {
  brapiToken?: string
  projectId?: string
  verifyToken?: (idToken: string) => Promise<string>
  fetchImpl?: typeof fetch
  /** requisições permitidas por usuário a cada minuto */
  limitPerMinute?: number
  now?: () => number
}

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
  results?: { symbol?: string; longName?: string; shortName?: string; regularMarketPrice?: number; regularMarketChangePercent?: number }[]
}

export function createQuoteHandler(deps: QuoteDeps) {
  const fetchImpl = deps.fetchImpl ?? fetch
  const now = deps.now ?? Date.now
  const limit = deps.limitPerMinute ?? 60
  const hits = new Map<string, number[]>()
  const verify = deps.verifyToken ?? (deps.projectId ? createFirebaseVerifier(deps.projectId) : undefined)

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

    // 2) validação de entrada
    const ticker = new URL(request.url).searchParams.get('ticker')?.trim().toUpperCase() ?? ''
    if (!TICKER_RE.test(ticker)) return json({ error: 'invalid_ticker' }, 400)

    // 3) limite por usuário (best-effort: memória da instância serverless)
    const t = now()
    const recent = (hits.get(uid) ?? []).filter((x) => t - x < 60_000)
    if (recent.length >= limit) return json({ error: 'rate_limited' }, 429, { 'Retry-After': '60' })
    hits.set(uid, [...recent, t])
    if (hits.size > 5000) for (const [k, v] of hits) if (v.every((x) => t - x >= 60_000)) hits.delete(k)

    // 4) consulta ao provedor (token só aqui, com timeout)
    let upstream: Response
    try {
      upstream = await fetchImpl(`https://brapi.dev/api/quote/${encodeURIComponent(ticker)}`, {
        headers: { Authorization: `Bearer ${deps.brapiToken}` },
        signal: AbortSignal.timeout(8000),
      })
    } catch {
      return json({ error: 'upstream_unavailable' }, 502)
    }
    if (upstream.status === 404) return json({ error: 'not_found' }, 404)
    if (upstream.status === 429) return json({ error: 'upstream_rate_limited' }, 429, { 'Retry-After': '60' })
    if (!upstream.ok) return json({ error: 'upstream_error' }, 502)

    let data: Upstream
    try { data = (await upstream.json()) as Upstream } catch { return json({ error: 'upstream_error' }, 502) }
    const r = data.results?.[0]
    if (!r || typeof r.regularMarketPrice !== 'number') return json({ error: 'not_found' }, 404)

    // 5) resposta mínima: só o que a UI usa (nada do provedor vaza)
    return json({
      symbol: r.symbol ?? ticker,
      name: r.longName ?? r.shortName ?? ticker,
      price: r.regularMarketPrice,
      changePct: r.regularMarketChangePercent ?? 0,
    })
  }
}

// --- entrada da Vercel (Web Standard handler) ---
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const handler = createQuoteHandler({
  brapiToken: env.BRAPI_TOKEN,
  projectId: env.FIREBASE_PROJECT_ID ?? env.VITE_FIREBASE_PROJECT_ID,
})

export function GET(request: Request) { return handler(request) }
export function POST() { return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET' }) }
