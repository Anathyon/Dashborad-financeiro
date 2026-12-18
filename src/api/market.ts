import { fetchJson } from '@/lib/http'
import { proxyHeaders, quoteUrl, type Quote } from './brapi'

/**
 * Dados de mercado pelo nosso proxy (/api/quote): gráfico, fundamentos, proventos, busca e explorador de ativos.
 * Os formatos espelham o que api/quote.ts devolve (já normalizado e conferido lá).
 */

export type ChartRange = '1mo' | '6mo' | 'ytd' | '1y' | '5y' | 'max'
export const CHART_RANGE_LABELS: Record<ChartRange, string> = { '1mo': '1 mês', '6mo': '6 meses', ytd: 'No ano', '1y': '1 ano', '5y': '5 anos', max: 'Tudo' }
/** Rótulo curto dos botões de período. */
export const CHART_RANGE_SHORT: Record<ChartRange, string> = { '1mo': '1M', '6mo': '6M', ytd: 'Ano', '1y': '1A', '5y': '5A', max: 'Máx' }

export interface PricePoint {
  date: string
  close: number
  /** fechamento ajustado por proventos e desdobramentos (rentabilidade total) */
  adjClose?: number
  /** quantidade negociada no período */
  volume?: number
}

export interface PriceHistory { symbol: string; range: ChartRange; interval: '1d' | '1wk' | '1mo'; points: PricePoint[] }

/** Provento por ação. `comDate`: último dia com direito; `paymentDate` pode faltar (ainda sem data). */
export interface CashDividend { type: string; rate: number; comDate: string; paymentDate?: string; relatedTo?: string }

export interface IncomeYear { year: number; revenue?: number; grossProfit?: number; ebit?: number; netIncome?: number }

/** Frações (0,31 = 31%) nos campos de margem, retorno e crescimento, como vêm do provedor. */
export interface AssetStats {
  marketCap?: number; enterpriseValue?: number; sharesOutstanding?: number; floatShares?: number; bookValuePerShare?: number
  priceToBook?: number; trailingPE?: number; eps?: number; evToEbitda?: number; evToEbit?: number; evToRevenue?: number
  beta?: number; yearChange?: number; netIncome?: number; pegRatio?: number
}

export interface AssetFinancial {
  revenue?: number; ebitda?: number; grossProfit?: number; totalCash?: number; totalDebt?: number; freeCashflow?: number
  operatingCashflow?: number; grossMargin?: number; ebitdaMargin?: number; operatingMargin?: number; profitMargin?: number
  roe?: number; roa?: number; roic?: number; currentRatio?: number; quickRatio?: number; debtToEquity?: number
  netDebtToEbitda?: number; netDebtToEquity?: number; revenueGrowth?: number; earningsGrowth?: number
}

export interface AssetBalance {
  date: string; totalAssets?: number; currentAssets?: number; currentLiabilities?: number; totalLiabilities?: number; equity?: number; cash?: number
}

export interface FiiData {
  price?: number; navPerShare?: number; priceToNav?: number; dy12m?: number; dy1m?: number; monthlyReturn?: number
  investors?: number; shares?: number; equity?: number; totalAssets?: number
  segment?: string; type?: string; management?: string; mandate?: string; administrator?: string; cnpj?: string; asOf?: string
  vacancy?: number; properties?: number; propertiesDate?: string
}

export interface AssetDetail {
  symbol: string
  name: string
  shortName?: string
  logo?: string
  currency?: string
  kind: 'stock' | 'fii'
  profile?: { sector?: string; industry?: string; website?: string; city?: string; state?: string; summary?: string; employees?: number }
  stats?: AssetStats
  financial?: AssetFinancial
  income: IncomeYear[]
  balance?: AssetBalance
  dividends: CashDividend[]
  fii?: FiiData
  /** cotação de quando os fundamentos foram buscados (cache longo: a tela prefere o histórico diário) */
  quote?: Quote
  /** fechamentos mensais desde o início (data do 1º pregão de cada mês) */
  monthly: PricePoint[]
}

export interface MarketItem {
  symbol: string; name: string; price?: number; changePct?: number; volume?: number; marketCap?: number
  logo?: string; sector?: string; type?: string
}

export type BrowseCategory = 'acoes' | 'fiis' | 'etfs' | 'bdrs'
export const BROWSE_CATEGORY_LABELS: Record<BrowseCategory, string> = { acoes: 'Ações', fiis: 'FIIs', etfs: 'ETFs', bdrs: 'BDRs' }
export type BrowseSort = 'volume' | 'gainers' | 'losers' | 'marketcap'
export const BROWSE_SORT_LABELS: Record<BrowseSort, string> = {
  volume: 'Mais negociados', gainers: 'Maiores altas', losers: 'Maiores baixas', marketcap: 'Maior valor de mercado',
}

export interface BrowsePage { items: MarketItem[]; page: number; totalPages: number }

const proxy = async <T>(query: string): Promise<T> => fetchJson<T>(quoteUrl(query), { headers: await proxyHeaders() })
const code = (ticker: string) => encodeURIComponent(ticker.trim().toUpperCase())

export const fetchHistory = (ticker: string, range: ChartRange) => proxy<PriceHistory>(`history=${code(ticker)}&range=${range}`)

export const fetchAsset = (ticker: string) => proxy<AssetDetail>(`asset=${code(ticker)}`)

/** Busca por código ou nome (mínimo de 2 letras; o proxy recusa símbolos estranhos). */
export const searchAssets = async (q: string) => (await proxy<{ items: MarketItem[] }>(`list=search&q=${encodeURIComponent(q.trim())}`)).items

export const browseAssets = (category: BrowseCategory, sort: BrowseSort, page = 1) =>
  proxy<BrowsePage>(`list=browse&category=${category}&sort=${sort}&page=${page}`)

/** O que a busca aceita (o mesmo formato conferido no proxy). */
export const isSearchable = (q: string) => /^[\p{L}\p{N} .&-]{2,30}$/u.test(q.normalize('NFC').trim().replace(/\s+/g, ' '))
