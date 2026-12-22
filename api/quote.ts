/**
 * Proxy de dados de mercado (Vercel Function).
 *
 * Por que existe: o token da brapi NUNCA deve ir para o navegador. Aqui ele vive só no servidor
 * (BRAPI_TOKEN). Para impedir que terceiros usem nossa cota, exigimos um ID token válido do
 * Firebase Auth e aplicamos limite de requisições por usuário e um limite global de consultas ao provedor.
 *
 * Pedidos aceitos (GET /api/quote):
 *   ?ticker=PETR4                     cotação (do retrato do mercado, sem gastar a cota; cache de 15 min no pregão)
 *   ?index=IBOV&range=1y              fechamentos mensais de um índice (comparação da carteira)
 *   ?history=PETR4&range=1y           gráfico de um ativo ou índice (1mo, 6mo, ytd, 1y, 5y, max)
 *   ?asset=PETR4                      fundamentos, DRE, balanço, proventos e, para FIIs, indicadores e vacância
 *   ?list=search&q=itau               busca de ativos
 *   ?list=browse&category=acoes&sort=volume&page=1   explorador (acoes, fiis, etfs, bdrs × volume, gainers, losers, marketcap)
 * Respostas ficam em cache (de 10 min a 6 h, conforme o dado) para várias pessoas não gastarem a cota com o mesmo pedido.
 * Com o pregão fechado (noite e fim de semana), o que acompanha o preço fica guardado até a próxima abertura.
 * Cotações saem de um retrato do mercado inteiro tirado da lista da brapi (2 consultas que não gastam a cota, a cada
 * 15 min); só um ativo fora da lista vai à consulta individual, que gasta.
 * CORS: só para os endereços do Firebase Hosting do projeto (e os de QUOTE_ALLOWED_ORIGINS), que servem o mesmo app.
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
  /** consultas que gastam a cota da brapi (tudo menos a lista), por usuário por dia; 0 desliga */
  dailyQuotaPerUser?: number
  /** consultas que gastam a cota por dia somando todos os usuários; 0 (padrão) desliga */
  dailyQuotaGlobal?: number
  /** onde ficam contadores e cache; padrão: memória da instância */
  store?: SharedStore
  /** cotações pelo retrato do mercado (lista da brapi, sem cota); desligado, toda cotação é uma consulta individual */
  listQuotes?: boolean
  /** outros endereços do app (ex.: Firebase Hosting) que podem chamar o proxy pelo navegador (CORS) */
  allowedOrigins?: readonly string[]
  now?: () => number
  /** espera entre tentativas (os testes trocam por uma que não espera) */
  sleep?: (ms: number) => Promise<void>
}

/** Quanto tempo cada resposta fica em cache no servidor (segundos). */
export const CACHE_TTL = {
  /** o plano atual entrega cotações com até 30 min de atraso (x-plan-data-freshness): consultar mais vezes só gastaria a cota */
  quote: 15 * 60,
  /** histórico mensal (índice ou ativo) e semanal: muda uma vez por dia */
  history: 6 * 3600,
  /** histórico diário: o último ponto acompanha o pregão */
  historyDaily: 30 * 60,
  /** fundamentos, dividendos e dados de FII */
  asset: 6 * 3600,
  search: 3600,
  browse: 10 * 60,
} as const

/** Períodos do gráfico de um ativo e o intervalo de cada um (pontos suficientes sem respostas enormes). */
export const CHART_RANGES: Readonly<Record<string, '1d' | '1wk' | '1mo'>> = {
  '1mo': '1d', '6mo': '1d', ytd: '1d', '1y': '1d', '5y': '1wk', max: '1mo',
}

/** Listas do explorador de ativos: o filtro da brapi de cada categoria (nunca vem do cliente). */
export const BROWSE_CATEGORIES: Readonly<Record<string, string>> = {
  acoes: 'type=stock', fiis: 'subType=fii', etfs: 'subType=etf', bdrs: 'type=bdr',
}
export const BROWSE_SORTS = ['volume', 'gainers', 'losers', 'marketcap'] as const
/** Busca: letras (com acento), números, espaço, ponto, hífen e &. */
const SEARCH_RE = /^[\p{L}\p{N} .&-]{2,30}$/u
/** Ticker do mercado fracionário (PETR4F): duplica o ativo principal nas listas. */
const FRACTIONAL_RE = /^[A-Z]{4}\d{1,2}F$/
const PAGE_SIZE = 30
/** Esperas antes de repetir uma consulta recusada por concorrência (429 da brapi). */
const UPSTREAM_RETRY_MS = [500, 1500]
/** Abaixo disto (consultas restantes na janela mensal), o log avisa. */
const QUOTA_WARNING = 100
/** Erros definitivos também ficam no cache (s): um código que não existe não gasta a cota a cada pedido. */
const NEGATIVE_TTL: Readonly<Record<string, number>> = { not_found: 3600, plan_limit: 6 * 3600 }
/** Consultas que gastam a cota, por usuário por dia: uma conta sozinha não esgota a cota mensal do app. */
const DAILY_QUOTA_PER_USER = 40
/** Depois de uma falha da lista, quanto esperar para tentar de novo (s); enquanto isso vale o último retrato. */
const SNAPSHOT_RETRY_S = 60
/** Até quanto tempo depois de vencer, o último retrato ainda serve quando a lista falha (s). */
const SNAPSHOT_STALE_S = 3600
/**
 * Altas e baixas do dia só entre os mais negociados e com giro mínimo (preço × quantidade): sem isso, papéis sem
 * liquidez (dez negócios num dia) dominam a lista.
 */
const MOVERS_POOL = 200
export const MOVERS_MIN_TRADED = 500_000
/** Itens por página no retrato do mercado (o máximo da brapi; o mercado inteiro cabe em 2 páginas). */
const SNAPSHOT_PAGE = 2000
const SNAPSHOT_KEY = 'quote:snap'

/**
 * Pregão da B3 com folga, no horário de Brasília (UTC−3 o ano todo desde 2019): dias úteis, das 10h às 19h. A brapi
 * entrega com até 30 min de atraso, então o último preço do dia chega lá pelas 18h30. Feriados não entram: nesses
 * dias o cache só dura menos do que poderia.
 */
const BRT_OFFSET_MS = -3 * 3600_000
const MARKET_OPEN_MIN = 10 * 60
const MARKET_CLOSE_MIN = 19 * 60

/**
 * Quantos segundos guardar um dado que acompanha o preço. Pregão aberto: `ttl` (com `aligned`, só até o fim da janela
 * de `ttl` segundos do relógio, como :00, :15, :30 e :45, para o que sai de um mesmo retrato vencer junto). Pregão
 * fechado: até a próxima abertura, porque à noite e no fim de semana o preço não muda.
 */
export function marketTtl(nowMs: number, ttl: number, aligned = false): number {
  const local = new Date(nowMs + BRT_OFFSET_MS)
  const day = local.getUTCDay()
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes()
  const weekday = day >= 1 && day <= 5
  if (weekday && minutes >= MARKET_OPEN_MIN && minutes < MARKET_CLOSE_MIN) {
    return aligned ? Math.max(60, ttl - (Math.floor(nowMs / 1000) % ttl)) : ttl
  }
  const open = new Date(local)
  open.setUTCHours(MARKET_OPEN_MIN / 60, 0, 0, 0)
  if (!weekday || minutes >= MARKET_CLOSE_MIN) {
    do open.setUTCDate(open.getUTCDate() + 1)
    while (open.getUTCDay() === 0 || open.getUTCDay() === 6)
  }
  return Math.max(60, Math.ceil((open.getTime() - local.getTime()) / 1000))
}

/** Dado que muda pouco (fundamentos, histórico mensal): `ttl`, ou mais, se o pregão só abrir depois disso. */
const slowTtl = (nowMs: number, ttl: number) => Math.max(ttl, marketTtl(nowMs, ttl))

/** Busca numa tabela fechada sem cair no protótipo do objeto (category=constructor, range=toString...). */
const own = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined => (Object.hasOwn(table, key) ? table[key] : undefined)

/** Resposta guardada no cache: o corpo, ou um erro definitivo ({ error, status }). Conteúdo ilegível conta como ausente. */
function readCached(raw: string | null | undefined): { body: unknown } | { error: string; status: number } | undefined {
  if (!raw) return undefined
  try {
    const value: unknown = JSON.parse(raw)
    if (isObj(value) && typeof value.error === 'string') return { error: value.error, status: num(value.status) ?? 404 }
    return { body: value }
  } catch {
    return undefined
  }
}

/** Endereços de origem aceitos no CORS: só https, sem caminho. */
const ORIGIN_RE = /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/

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

// ---------------------------------------------------------------------------------------------
// Normalização: só o que a UI usa, com tipos conferidos (nada do provedor vaza sem passar por aqui)
// ---------------------------------------------------------------------------------------------
type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const str = (v: unknown, max = 200): string | undefined => {
  if (typeof v !== 'string') return undefined
  const s = v.trim()
  return s ? s.slice(0, max) : undefined
}
/** Data (ISO ou "AAAA-MM-DD ...") para AAAA-MM-DD. */
const day = (v: unknown): string | undefined => {
  const s = str(v, 40)
  if (!s) return undefined
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s)
  return m?.[1]
}
/** Só ícones da própria brapi, e não o genérico dela (ativo sem logo). */
const logo = (v: unknown): string | undefined => {
  const s = str(v, 300)
  return s && /^https:\/\/icons\.brapi\.dev\/[\w./-]+\.(svg|png)$/.test(s) && !/\/BRAPI\.(svg|png)$/i.test(s) ? s : undefined
}
const httpUrl = (v: unknown): string | undefined => {
  const s = str(v, 300)
  if (!s) return undefined
  try {
    const u = new URL(s)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined
  } catch {
    return undefined
  }
}
/** Remove as chaves com undefined (o JSON fica menor e os testes, exatos). */
const compact = <T extends Raw>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

export interface QuoteBody {
  symbol: string; name: string; price: number; changePct: number
  change?: number; previousClose?: number; open?: number; dayHigh?: number; dayLow?: number; volume?: number
  marketCap?: number; yearLow?: number; yearHigh?: number; logo?: string; time?: string
}

export function normalizeQuote(r: Raw, ticker: string): QuoteBody | null {
  const price = num(r.regularMarketPrice)
  if (price === undefined) return null
  const time = str(r.regularMarketTime, 40)
  return compact({
    symbol: str(r.symbol, 12) ?? ticker,
    name: str(r.longName) ?? str(r.shortName) ?? ticker,
    price,
    changePct: num(r.regularMarketChangePercent) ?? 0,
    change: num(r.regularMarketChange),
    previousClose: num(r.regularMarketPreviousClose),
    open: num(r.regularMarketOpen),
    dayHigh: num(r.regularMarketDayHigh),
    dayLow: num(r.regularMarketDayLow),
    volume: num(r.regularMarketVolume),
    marketCap: num(r.marketCap),
    yearLow: num(r.fiftyTwoWeekLow),
    yearHigh: num(r.fiftyTwoWeekHigh),
    logo: logo(r.logourl),
    time: time && !Number.isNaN(Date.parse(time)) ? new Date(time).toISOString() : undefined,
  })
}

export interface HistoryPoint { date: string; close: number; adjClose?: number; volume?: number }

/**
 * Pontos válidos em ordem de data, um por dia (o último vence), com o fechamento ajustado e a quantidade negociada
 * quando existem (a liquidez média sai de preço × quantidade).
 */
export function normalizeHistory(raw: unknown): HistoryPoint[] {
  const byDate = new Map<string, HistoryPoint>()
  for (const p of Array.isArray(raw) ? raw : []) {
    if (!isObj(p)) continue
    const date = num(p.date)
    const close = num(p.close)
    if (date === undefined || close === undefined || close <= 0) continue
    const adj = num(p.adjustedClose)
    const volume = num(p.volume)
    const key = new Date(date * 1000).toISOString().slice(0, 10)
    byDate.set(key, compact({ date: key, close, adjClose: adj !== undefined && adj > 0 ? adj : undefined, volume: volume !== undefined && volume >= 0 ? volume : undefined }))
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export interface DividendEntry { type: string; rate: number; comDate: string; paymentDate?: string; relatedTo?: string }
export interface IncomeYear { year: number; revenue?: number; grossProfit?: number; ebit?: number; netIncome?: number }

export interface AssetBody {
  symbol: string; name: string; shortName?: string; logo?: string; currency?: string
  kind: 'stock' | 'fii'
  profile?: { sector?: string; industry?: string; website?: string; city?: string; state?: string; summary?: string; employees?: number }
  stats?: Record<string, number>
  financial?: Record<string, number>
  income: IncomeYear[]
  balance?: { date: string } & Record<string, number | string>
  dividends: DividendEntry[]
  fii?: Record<string, number | string>
  /** cotação no momento da consulta (o cache dos fundamentos é longo: a tela prefere o histórico diário) */
  quote?: QuoteBody
  /** fechamentos mensais desde o início (data do 1º pregão de cada mês) */
  monthly: HistoryPoint[]
}

const pick = (src: unknown, map: Record<string, string>): Record<string, number> | undefined => {
  if (!isObj(src)) return undefined
  const out: Record<string, number> = {}
  for (const [to, from] of Object.entries(map)) {
    const v = num(src[from])
    if (v !== undefined) out[to] = v
  }
  return Object.keys(out).length ? out : undefined
}

const STATS_FIELDS = {
  marketCap: 'marketCap', enterpriseValue: 'enterpriseValue', sharesOutstanding: 'sharesOutstanding', floatShares: 'floatShares',
  bookValuePerShare: 'bookValue', priceToBook: 'priceToBook', trailingPE: 'trailingPE', eps: 'trailingEps',
  evToEbitda: 'enterpriseToEbitda', evToEbit: 'enterpriseToEbit', evToRevenue: 'enterpriseToRevenue', beta: 'beta',
  yearChange: '52WeekChange', netIncome: 'netIncomeToCommon', pegRatio: 'pegRatio',
}
const FINANCIAL_FIELDS = {
  revenue: 'totalRevenue', ebitda: 'ebitda', grossProfit: 'grossProfits', totalCash: 'totalCash', totalDebt: 'totalDebt',
  freeCashflow: 'freeCashflow', operatingCashflow: 'operatingCashflow', grossMargin: 'grossMargins', ebitdaMargin: 'ebitdaMargins',
  operatingMargin: 'operatingMargins', profitMargin: 'profitMargins', roe: 'returnOnEquity', roa: 'returnOnAssets',
  roic: 'returnOnInvestedCapital', currentRatio: 'currentRatio', quickRatio: 'quickRatio', debtToEquity: 'debtToEquity',
  netDebtToEbitda: 'netDebtToEbitda', netDebtToEquity: 'netDebtToEquity', revenueGrowth: 'revenueGrowth', earningsGrowth: 'earningsGrowth',
}
const BALANCE_FIELDS = {
  totalAssets: 'totalAssets', currentAssets: 'totalCurrentAssets', currentLiabilities: 'totalCurrentLiabilities',
  totalLiabilities: 'totalLiab', equity: 'totalStockholderEquity', cash: 'cash',
}
const FII_FIELDS = {
  price: 'price', navPerShare: 'navPerShare', priceToNav: 'priceToNav', dy12m: 'dividendYield12m', dy1m: 'dividendYield1m',
  monthlyReturn: 'monthlyReturn', investors: 'totalInvestors', shares: 'sharesOutstanding', equity: 'equity', totalAssets: 'totalAssets',
}

/** Uma linha por ano (DRE anual), do mais antigo ao mais recente. */
export function normalizeIncome(raw: unknown): IncomeYear[] {
  const byYear = new Map<number, IncomeYear>()
  for (const row of Array.isArray(raw) ? raw : []) {
    if (!isObj(row) || (row.type !== undefined && row.type !== 'yearly')) continue
    const end = day(row.endDate)
    if (!end) continue
    const year = Number(end.slice(0, 4))
    if (byYear.has(year)) continue
    byYear.set(year, compact({ year, revenue: num(row.totalRevenue), grossProfit: num(row.grossProfit), ebit: num(row.ebit), netIncome: num(row.netIncome) }))
  }
  return [...byYear.values()].sort((a, b) => a.year - b.year)
}

/** Proventos em dinheiro (dividendos, JCP, rendimentos), do mais recente ao mais antigo. */
export function normalizeDividends(raw: unknown): DividendEntry[] {
  const out: DividendEntry[] = []
  for (const d of Array.isArray(raw) ? raw : []) {
    if (!isObj(d)) continue
    const rate = num(d.rate)
    const comDate = day(d.lastDatePrior)
    const type = str(d.label, 30)?.toUpperCase()
    if (rate === undefined || rate <= 0 || !comDate || !type) continue
    out.push(compact({ type, rate, comDate, paymentDate: day(d.paymentDate), relatedTo: str(d.relatedTo, 60) }))
  }
  return out.sort((a, b) => b.comDate.localeCompare(a.comDate) || (b.paymentDate ?? '').localeCompare(a.paymentDate ?? '')).slice(0, 400)
}

export function normalizeAsset(r: Raw, ticker: string, fiiInfo?: Raw, fiiProps?: Raw): AssetBody {
  const profile = isObj(r.summaryProfile) ? r.summaryProfile : undefined
  const balanceRows = (Array.isArray(r.balanceSheetHistory) ? r.balanceSheetHistory : []).filter(isObj).filter((b) => b.type === undefined || b.type === 'yearly')
  const latestBalance = balanceRows.map((b) => ({ b, date: day(b.endDate) })).filter((x) => x.date).sort((a, b) => b.date!.localeCompare(a.date!))[0]
  const balanceValues = latestBalance ? pick(latestBalance.b, BALANCE_FIELDS) : undefined
  const dividendsData = isObj(r.dividendsData) ? r.dividendsData : undefined

  let fii: Record<string, number | string> | undefined
  if (fiiInfo) {
    const summary = fiiProps && isObj(fiiProps.summary) ? fiiProps.summary : undefined
    fii = compact({
      ...pick(fiiInfo, FII_FIELDS),
      segment: str(fiiInfo.segmentoAtuacao, 60),
      type: str(fiiInfo.segmentType, 20),
      management: str(fiiInfo.tipoGestao, 30),
      mandate: str(fiiInfo.mandate, 60),
      administrator: str(fiiInfo.administratorName, 120),
      cnpj: str(fiiInfo.cnpj, 20),
      asOf: day(fiiInfo.asOfDate),
      vacancy: num(summary?.vacancyRate),
      properties: num(summary?.count),
      propertiesDate: fiiProps ? day(fiiProps.referenceDate) : undefined,
    }) as Record<string, number | string>
  }

  return compact({
    symbol: str(r.symbol, 12) ?? ticker,
    name: str(r.longName) ?? str(r.shortName) ?? ticker,
    shortName: str(r.shortName, 80),
    logo: logo(r.logourl),
    currency: str(r.currency, 5),
    kind: fii ? 'fii' : 'stock',
    profile: profile ? compact({
      sector: str(profile.sectorDisp) ?? str(profile.sector),
      industry: str(profile.industryDisp) ?? str(profile.industry),
      website: httpUrl(profile.website),
      city: str(profile.city, 80),
      state: str(profile.state, 40),
      summary: str(profile.longBusinessSummary, 4000),
      employees: num(profile.fullTimeEmployees),
    }) : undefined,
    stats: pick(r.defaultKeyStatistics, STATS_FIELDS),
    financial: pick(r.financialData, FINANCIAL_FIELDS),
    income: normalizeIncome(r.incomeStatementHistory),
    balance: latestBalance && balanceValues ? { date: latestBalance.date!, ...balanceValues } : undefined,
    dividends: normalizeDividends(dividendsData?.cashDividends),
    fii,
    quote: normalizeQuote(r, ticker) ?? undefined,
    monthly: normalizeHistory(r.historicalDataPrice),
  }) as AssetBody
}

export interface ListItem {
  symbol: string; name: string; price?: number; changePct?: number; volume?: number; marketCap?: number
  logo?: string; sector?: string; type?: string
}

export function normalizeListItems(raw: unknown): ListItem[] {
  const out: ListItem[] = []
  for (const s of Array.isArray(raw) ? raw : []) {
    if (!isObj(s)) continue
    const symbol = str(s.stock, 12)
    if (!symbol || !TICKER_RE.test(symbol) || FRACTIONAL_RE.test(symbol)) continue
    out.push(compact({
      symbol,
      name: str(s.name) ?? symbol,
      price: num(s.close),
      changePct: num(s.change),
      volume: num(s.volume),
      marketCap: num(s.market_cap),
      logo: logo(s.logo),
      sector: str(s.sector, 60),
      type: str(s.subType, 20) ?? str(s.type, 20),
    }))
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Pedidos aceitos (tudo vem de listas fechadas ou de formatos conferidos)
// ---------------------------------------------------------------------------------------------
export type Mode =
  | { kind: 'quote'; ticker: string }
  | { kind: 'index'; index: string; symbol: string; range: string }
  | { kind: 'history'; ticker: string; symbol: string; range: string; interval: string }
  | { kind: 'asset'; ticker: string }
  | { kind: 'search'; q: string }
  | { kind: 'browse'; category: string; filter: string; sort: (typeof BROWSE_SORTS)[number]; page: number }

function parseMode(params: URLSearchParams): Mode | { error: string } {
  const index = params.get('index')
  if (index !== null) {
    const name = index.trim().toUpperCase()
    const symbol = own(INDEXES, name)
    const range = params.get('range') ?? ''
    if (!symbol || !HISTORY_RANGES.has(range)) return { error: 'invalid_index' }
    return { kind: 'index', index: name, symbol, range }
  }
  const history = params.get('history')
  if (history !== null) {
    const ticker = history.trim().toUpperCase()
    const range = params.get('range') ?? ''
    const interval = own(CHART_RANGES, range)
    const symbol = own(INDEXES, ticker) ?? (TICKER_RE.test(ticker) ? ticker : undefined)
    if (!symbol || !interval) return { error: 'invalid_history' }
    return { kind: 'history', ticker, symbol, range, interval }
  }
  const asset = params.get('asset')
  if (asset !== null) {
    const ticker = asset.trim().toUpperCase()
    return TICKER_RE.test(ticker) ? { kind: 'asset', ticker } : { error: 'invalid_ticker' }
  }
  const list = params.get('list')
  if (list === 'search') {
    const q = (params.get('q') ?? '').normalize('NFC').trim().replace(/\s+/g, ' ')
    return SEARCH_RE.test(q) ? { kind: 'search', q } : { error: 'invalid_search' }
  }
  if (list === 'browse') {
    const category = params.get('category') ?? ''
    const filter = own(BROWSE_CATEGORIES, category)
    const sort = params.get('sort') ?? 'volume'
    const page = Number(params.get('page') ?? '1')
    if (!filter || !(BROWSE_SORTS as readonly string[]).includes(sort) || !Number.isInteger(page) || page < 1 || page > 100) return { error: 'invalid_list' }
    return { kind: 'browse', category, filter, sort: sort as (typeof BROWSE_SORTS)[number], page }
  }
  if (list !== null) return { error: 'invalid_list' }
  const ticker = params.get('ticker')?.trim().toUpperCase() ?? ''
  return TICKER_RE.test(ticker) ? { kind: 'quote', ticker } : { error: 'invalid_ticker' }
}

/** Chave e validade de cada pedido no cache do servidor (s), e quanto o navegador pode guardar a resposta. */
export function cachePlan(mode: Mode, nowMs: number): { key: string; ttl: number; browserMaxAge: number } {
  switch (mode.kind) {
    // a cotação vence junto com o retrato do mercado de onde ela sai
    case 'quote': return { key: `quote:q:${mode.ticker}`, ttl: marketTtl(nowMs, CACHE_TTL.quote, true), browserMaxAge: 300 }
    case 'index': return { key: `quote:h:${mode.index}:${mode.range}`, ttl: slowTtl(nowMs, CACHE_TTL.history), browserMaxAge: 3600 }
    case 'history': {
      const daily = mode.interval === '1d'
      const ttl = daily ? marketTtl(nowMs, CACHE_TTL.historyDaily) : slowTtl(nowMs, CACHE_TTL.history)
      return { key: `quote:c:${mode.ticker}:${mode.range}`, ttl, browserMaxAge: daily ? 900 : 3600 }
    }
    case 'asset': return { key: `quote:a:${mode.ticker}`, ttl: slowTtl(nowMs, CACHE_TTL.asset), browserMaxAge: 1800 }
    case 'search': return { key: `quote:s:${mode.q.toLowerCase()}`, ttl: CACHE_TTL.search, browserMaxAge: 600 }
    case 'browse': return { key: `quote:l:${mode.category}:${mode.sort}:${mode.page}`, ttl: marketTtl(nowMs, CACHE_TTL.browse), browserMaxAge: 300 }
  }
}

/** Erro que vira resposta HTTP (sem detalhes do provedor). */
class ProxyError extends Error {
  status: number
  code: string
  headers: Record<string, string>
  constructor(status: number, code: string, headers: Record<string, string> = {}) {
    super(code)
    this.status = status
    this.code = code
    this.headers = headers
  }
}

export function createQuoteHandler(deps: QuoteDeps) {
  const fetchImpl = deps.fetchImpl ?? fetch
  const now = deps.now ?? Date.now
  const limit = deps.limitPerMinute ?? 60
  const globalLimit = deps.globalLimitPerMinute ?? 300
  const store = deps.store ?? createMemoryStore(now)
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  // A brapi atende uma consulta por vez por token (x-brapi-concurrency-limit: 1). Na mesma instância as consultas
  // entram em fila; se outra instância estiver consultando no mesmo instante, ela responde 429 e tentamos de novo.
  let queue: Promise<unknown> = Promise.resolve()
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task)
    queue = run.catch(() => undefined)
    return run
  }
  // Se o Redis falhar, o app segue funcionando sem limite compartilhado nem cache (e o erro vai para o log).
  const safe = async <T>(op: Promise<T>): Promise<T | undefined> => {
    try { return await op } catch (error) { console.error('[quote] armazenamento indisponível:', error instanceof Error ? error.message : error); return undefined }
  }
  // Contadores dos limites: se o Redis falhar, contam na memória da instância (os limites continuam valendo).
  const fallbackCounters = createMemoryStore(now)
  const count = async (key: string, ttlSeconds: number): Promise<number> => {
    try {
      return await store.incr(key, ttlSeconds)
    } catch (error) {
      console.error('[quote] armazenamento indisponível, contando na memória:', error instanceof Error ? error.message : error)
      return fallbackCounters.incr(key, ttlSeconds)
    }
  }
  const dailyPerUser = deps.dailyQuotaPerUser ?? DAILY_QUOTA_PER_USER
  const dailyGlobal = deps.dailyQuotaGlobal ?? 0
  /** Conta uma consulta que gasta a cota. Passou do limite do dia: devolve os segundos até a virada (Brasília); senão 0. */
  async function overDailyQuota(uid: string | undefined): Promise<number> {
    const local = now() + BRT_OFFSET_MS
    const today = Math.floor(local / 86_400_000)
    const untilMidnight = Math.max(60, Math.ceil(((today + 1) * 86_400_000 - local) / 1000))
    if (uid && dailyPerUser > 0 && (await count(`quote:d:u:${uid}:${today}`, untilMidnight)) > dailyPerUser) return untilMidnight
    if (dailyGlobal > 0 && (await count(`quote:d:g:${today}`, untilMidnight)) > dailyGlobal) return untilMidnight
    return 0
  }
  const verify = deps.verifyToken ?? (deps.projectId ? createFirebaseVerifier(deps.projectId) : undefined)
  const verifyAppCheck = deps.verifyAppCheck ?? (deps.projectNumber ? createAppCheckVerifier(deps.projectNumber) : undefined)

  /**
   * Uma consulta ao provedor (token só aqui, com timeout). Cada chamada conta no limite global.
   * `planLimited`: 400–403 significa recurso ou período fora do plano contratado na brapi.
   * `uid`: quem pediu, para o limite diário das consultas que gastam a cota (todas menos a lista).
   */
  async function upstream(path: string, opts: { planLimited?: boolean; optional?: boolean; uid?: string } = {}): Promise<Raw | null> {
    if (!path.startsWith('/api/quote/list')) {
      const retryAfter = await overDailyQuota(opts.uid)
      if (retryAfter > 0) {
        if (opts.optional) return null
        throw new ProxyError(429, 'daily_limit', { 'Retry-After': String(retryAfter) })
      }
    }
    const minute = Math.floor(now() / 60_000)
    if ((await count(`quote:rl:g:${minute}`, 60)) > globalLimit) throw new ProxyError(429, 'rate_limited', { 'Retry-After': '60' })
    let res: Response
    try {
      // 429 da brapi (outra consulta ainda em andamento do lado deles): espera e tenta de novo, uma espera por vez
      const call = () => fetchImpl(`https://brapi.dev${path}`, { headers: { Authorization: `Bearer ${deps.brapiToken}` }, signal: AbortSignal.timeout(8000) })
      const withRetry = async (waits: readonly number[]): Promise<Response> => {
        const attempt = await call()
        if (attempt.status !== 429 || waits.length === 0) return attempt
        await sleep(waits[0]!)
        return withRetry(waits.slice(1))
      }
      res = await serial(() => withRetry(UPSTREAM_RETRY_MS))
    } catch {
      if (opts.optional) return null
      throw new ProxyError(502, 'upstream_unavailable')
    }
    // a cota mensal é de todo o app: avisa no log quando estiver acabando
    const left = Number(res.headers.get('x-ratelimit-remaining') ?? NaN)
    if (Number.isFinite(left) && left <= QUOTA_WARNING && res.headers.get('x-ratelimit-window')?.includes('d')) console.warn(`[quote] cota da brapi baixa: ${left} consultas restantes`)
    if (!res.ok && opts.optional) return null
    if (res.status === 404) throw new ProxyError(404, 'not_found')
    if (opts.planLimited && [400, 401, 402, 403].includes(res.status)) throw new ProxyError(403, 'plan_limit')
    if (res.status === 429) throw new ProxyError(429, 'upstream_rate_limited', { 'Retry-After': '60' })
    if (!res.ok) throw new ProxyError(502, 'upstream_error')
    try {
      const body: unknown = await res.json()
      if (isObj(body)) return body
    } catch { /* corpo inválido: tratado abaixo */ }
    if (opts.optional) return null
    throw new ProxyError(502, 'upstream_error')
  }

  /** Primeiro objeto de uma lista do corpo (results, fiis...). */
  const firstOf = (body: Raw | null, key: string): Raw | undefined => {
    const list = body?.[key]
    return Array.isArray(list) && isObj(list[0]) ? list[0] : undefined
  }
  const firstResult = (body: Raw | null) => firstOf(body, 'results')

  /**
   * Retrato do mercado: preço e variação do dia de todos os ativos, pela lista da brapi (que não gasta a cota). Fica
   * no cache compartilhado até o fim da janela de 15 min e, já lido, na memória da instância até a mesma hora.
   * Pedidos simultâneos esperam a mesma busca. Se alguma página falhar, nada vai para o cache: vale o último retrato
   * (até SNAPSHOT_STALE_S depois de vencer) e a lista só é tentada de novo depois de SNAPSHOT_RETRY_S.
   */
  type Snapshot = Map<string, QuoteBody>
  let snapshotMemo: { until: number; items: Snapshot } | undefined
  let snapshotLoading: Promise<Snapshot | undefined> | undefined
  let snapshotRetryAt = 0

  const toSnapshot = (items: readonly ListItem[]): Snapshot => {
    const map: Snapshot = new Map()
    for (const i of items) {
      if (i.price === undefined || i.price <= 0) continue
      map.set(i.symbol, compact({ symbol: i.symbol, name: i.name, price: i.price, changePct: i.changePct ?? 0, logo: i.logo }))
    }
    return map
  }

  const readSnapshot = (cached: string | null | undefined): Snapshot | undefined => {
    if (!cached) return undefined
    try { return new Map(Object.entries(JSON.parse(cached) as Record<string, QuoteBody>)) } catch { return undefined }
  }

  const fetchSnapshot = async (page = 1, acc: ListItem[] = []): Promise<ListItem[] | undefined> => {
    const body = await upstream(`/api/quote/list?limit=${SNAPSHOT_PAGE}&page=${page}&sortBy=volume&sortOrder=desc`, { optional: true })
    const stocks = body?.stocks
    if (!Array.isArray(stocks)) return undefined
    const items = normalizeListItems(stocks)
    const all = [...acc, ...items]
    const pages = Math.min(num(body?.totalPages) ?? 1, 5)
    return page < pages ? fetchSnapshot(page + 1, all) : all
  }

  async function marketSnapshot(): Promise<Snapshot | undefined> {
    const t = now()
    if (snapshotMemo && snapshotMemo.until > t) return snapshotMemo.items
    const stale = snapshotMemo && t - snapshotMemo.until < SNAPSHOT_STALE_S * 1000 ? snapshotMemo.items : undefined
    if (t < snapshotRetryAt) return stale
    snapshotLoading ??= (async () => {
      try {
        const ttl = marketTtl(t, CACHE_TTL.quote, true)
        let items = readSnapshot(await safe(store.get(SNAPSHOT_KEY)))
        if (!items) {
          const list = await fetchSnapshot()
          if (list?.length) {
            items = toSnapshot(list)
            await safe(store.set(SNAPSHOT_KEY, JSON.stringify(Object.fromEntries(items)), ttl))
          }
        }
        if (!items) {
          snapshotRetryAt = t + SNAPSHOT_RETRY_S * 1000
          return stale
        }
        snapshotMemo = { until: t + ttl * 1000, items }
        return items
      } finally {
        snapshotLoading = undefined
      }
    })()
    return snapshotLoading
  }

  async function load(mode: Mode, uid: string): Promise<unknown> {
    switch (mode.kind) {
      case 'quote': {
        if (deps.listQuotes ?? true) {
          const fromList = (await marketSnapshot())?.get(mode.ticker)
          if (fromList) return fromList
        }
        // fora da lista (ou sem retrato agora): a consulta individual, que gasta a cota
        const r = firstResult(await upstream(`/api/quote/${encodeURIComponent(mode.ticker)}`, { uid }))
        const quote = r && normalizeQuote(r, mode.ticker)
        if (!quote) throw new ProxyError(404, 'not_found')
        return quote
      }
      case 'index': {
        const r = firstResult(await upstream(`/api/quote/${encodeURIComponent(mode.symbol)}?range=${mode.range}&interval=1mo`, { planLimited: true, uid }))
        const points = normalizeHistory(r?.historicalDataPrice).map(({ date, close }) => ({ date, close }))
        if (points.length === 0) throw new ProxyError(404, 'not_found')
        return { symbol: mode.index, points }
      }
      case 'history': {
        const r = firstResult(await upstream(`/api/quote/${encodeURIComponent(mode.symbol)}?range=${mode.range}&interval=${mode.interval}`, { planLimited: true, uid }))
        const points = normalizeHistory(r?.historicalDataPrice)
        if (points.length === 0) throw new ProxyError(404, 'not_found')
        return { symbol: mode.ticker, range: mode.range, interval: mode.interval, points }
      }
      case 'asset': {
        const modules = 'summaryProfile,defaultKeyStatistics,financialData,incomeStatementHistory,balanceSheetHistory'
        // tudo numa consulta só (a cota é mensal): fundamentos, proventos, cotação e o histórico mensal completo
        const r = firstResult(await upstream(`/api/quote/${encodeURIComponent(mode.ticker)}?modules=${modules}&dividends=true&range=max&interval=1mo`, { planLimited: true, uid }))
        if (!r || num(r.regularMarketPrice) === undefined) throw new ProxyError(404, 'not_found')
        // Final 11 pode ser FII (ou unit/ETF): os dados de FII são opcionais e uma falha neles não derruba a página.
        let fiiInfo: Raw | undefined
        let fiiProps: Raw | undefined
        if (/11$/.test(mode.ticker)) {
          fiiInfo = firstOf(await upstream(`/api/v2/fii/indicators?symbols=${encodeURIComponent(mode.ticker)}`, { optional: true, uid }), 'fiis')
          if (fiiInfo) fiiProps = firstOf(await upstream(`/api/v2/fii/properties?symbols=${encodeURIComponent(mode.ticker)}`, { optional: true, uid }), 'fiis')
        }
        return normalizeAsset(r, mode.ticker, fiiInfo, fiiProps)
      }
      case 'search': {
        const body = await upstream(`/api/quote/list?search=${encodeURIComponent(mode.q)}&limit=20`)
        return { items: normalizeListItems(body?.stocks).slice(0, 12) }
      }
      case 'browse': {
        const traded = (i: ListItem) => (i.price ?? 0) * (i.volume ?? 0)
        if (mode.sort === 'gainers' || mode.sort === 'losers') {
          const body = await upstream(`/api/quote/list?${mode.filter}&sortBy=volume&sortOrder=desc&limit=${MOVERS_POOL}`)
          const pool = normalizeListItems(body?.stocks).filter((i) => i.changePct !== undefined && traded(i) >= MOVERS_MIN_TRADED)
          // altas: maior variação primeiro; baixas: menor primeiro
          pool.sort((a, b) => (mode.sort === 'gainers' ? (b.changePct ?? 0) - (a.changePct ?? 0) : (a.changePct ?? 0) - (b.changePct ?? 0)))
          return { items: pool.slice(0, PAGE_SIZE), page: 1, totalPages: 1 }
        }
        if (mode.sort === 'volume') {
          // "Mais negociados" é pelo dinheiro que girou (preço × quantidade): pela quantidade, ações de centavos
          // apareceriam na frente. A brapi só ordena por quantidade: os 200 primeiros dela são reordenados aqui.
          const body = await upstream(`/api/quote/list?${mode.filter}&sortBy=volume&sortOrder=desc&limit=${MOVERS_POOL}`)
          const pool = normalizeListItems(body?.stocks).sort((a, b) => traded(b) - traded(a))
          const totalPages = Math.max(1, Math.ceil(pool.length / PAGE_SIZE))
          return { items: pool.slice((mode.page - 1) * PAGE_SIZE, mode.page * PAGE_SIZE), page: mode.page, totalPages }
        }
        const body = await upstream(`/api/quote/list?${mode.filter}&sortBy=market_cap_basic&sortOrder=desc&limit=${PAGE_SIZE}&page=${mode.page}`)
        const totalPages = num(body?.totalPages)
        return { items: normalizeListItems(body?.stocks), page: mode.page, totalPages: totalPages && totalPages > 0 ? Math.min(totalPages, 100) : 1 }
      }
    }
  }

  // CORS: o app servido por outro endereço (Firebase Hosting) chama este proxy pelo navegador
  const origins = new Set((deps.allowedOrigins ?? []).filter((o) => ORIGIN_RE.test(o)))
  const corsFor = (request: Request): Record<string, string> | undefined => {
    const origin = request.headers.get('origin')
    return origin && origins.has(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : undefined
  }

  return async function handle(request: Request): Promise<Response> {
    const cors = corsFor(request)
    if (request.method === 'OPTIONS') {
      if (!cors) return json({ error: 'origin_not_allowed' }, 403)
      return new Response(null, {
        status: 204,
        headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': 'Authorization, X-Firebase-AppCheck', 'Access-Control-Max-Age': '86400' },
      })
    }
    const res = await route(request)
    if (cors) for (const [k, v] of Object.entries(cors)) res.headers.set(k, v)
    return res
  }

  async function route(request: Request): Promise<Response> {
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

    // 2) validação de entrada: só formatos conferidos e valores de listas fechadas chegam ao provedor
    const mode = parseMode(new URL(request.url).searchParams)
    if ('error' in mode) return json({ error: mode.error }, 400)

    // 3) limite por usuário (janela de um minuto)
    const minute = Math.floor(now() / 60_000)
    if ((await count(`quote:rl:u:${uid}:${minute}`, 60)) > limit) return json({ error: 'rate_limited' }, 429, { 'Retry-After': '60' })

    // 4) cache: o mesmo pedido feito por várias pessoas só vai ao provedor uma vez por período
    const plan = cachePlan(mode, now())
    const browserCache = { 'Cache-Control': `private, max-age=${plan.browserMaxAge}` }
    const hit = readCached(await safe(store.get(plan.key)))
    if (hit && 'error' in hit) return json({ error: hit.error }, hit.status, { 'X-Cache': 'HIT' })
    if (hit) return json(hit.body, 200, { ...browserCache, 'X-Cache': 'HIT' })

    // 5) consulta ao provedor (com o limite global) e resposta mínima
    try {
      const body = await load(mode, uid)
      await safe(store.set(plan.key, JSON.stringify(body), plan.ttl))
      return json(body, 200, { ...browserCache, 'X-Cache': 'MISS' })
    } catch (error) {
      if (error instanceof ProxyError) {
        // código inexistente ou fora do plano: a resposta fica no cache e o próximo pedido igual não gasta a cota
        const negativeTtl = NEGATIVE_TTL[error.code]
        if (negativeTtl) await safe(store.set(plan.key, JSON.stringify({ error: error.code, status: error.status }), negativeTtl))
        return json({ error: error.code }, error.status, error.headers)
      }
      console.error('[quote] falha inesperada:', error instanceof Error ? error.message : error)
      return json({ error: 'upstream_error' }, 502)
    }
  }
}

// --- entrada da Vercel (Web Standard handler) ---
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const kvUrl = env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL
const kvToken = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN
const projectId = env.FIREBASE_PROJECT_ID ?? env.VITE_FIREBASE_PROJECT_ID
const handler = createQuoteHandler({
  brapiToken: env.BRAPI_TOKEN,
  projectId,
  // Firebase Hosting do mesmo projeto, mais os endereços extras (separados por vírgula)
  allowedOrigins: [
    ...(projectId ? [`https://${projectId}.web.app`, `https://${projectId}.firebaseapp.com`] : []),
    ...(env.QUOTE_ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
  ],
  store: kvUrl && kvToken ? createRedisRestStore(kvUrl, kvToken) : undefined,
  globalLimitPerMinute: Number(env.QUOTE_GLOBAL_LIMIT_PER_MINUTE) || undefined,
  // vazio = padrão (40 por usuário, sem limite geral); "0" desliga
  dailyQuotaPerUser: env.QUOTE_DAILY_PER_USER ? Number(env.QUOTE_DAILY_PER_USER) : undefined,
  dailyQuotaGlobal: env.QUOTE_DAILY_LIMIT ? Number(env.QUOTE_DAILY_LIMIT) : undefined,
  requireAppCheck: env.QUOTE_REQUIRE_APPCHECK === 'true',
  projectNumber: env.FIREBASE_PROJECT_NUMBER,
})

export function GET(request: Request) { return handler(request) }
export function OPTIONS(request: Request) { return handler(request) }
export function POST() { return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET' }) }
