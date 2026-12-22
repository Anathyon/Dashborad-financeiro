import { useQueries, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { assetKey, type AssetClass } from '@/db'
import { todayIso } from '@/lib/dates'
import { fetchIndexHistory, fetchQuote, historyRange } from './brapi'
import { fetchSgsLatest, fetchSgsRange, SGS, SGS_HISTORY, type HistorySeries } from './bcb'
import { fetchCryptoQuote, fetchRates } from './currency'
import { fetchNews, type NewsSource } from './news'
import { savedQuery } from './saved'
import type { Currency } from '@/lib/money'

// A política de retry (shouldRetry) e o networkMode são definidos uma vez no QueryClient (App.tsx).

/**
 * Selic, CDI e IPCA mudam pouco (a Selic a cada reunião do Copom, o IPCA uma vez por mês) e o Banco Central às vezes fica
 * fora do ar: o último valor fica salvo no aparelho por até 31 dias e aparece com a data a que se refere.
 */
const INDICATOR_MAX_AGE = 31 * 24 * 3600_000

export const useIndicator = (key: keyof typeof SGS) =>
  useQuery({ ...savedQuery(['bcb', key], () => fetchSgsLatest(SGS[key]), { maxAge: INDICATOR_MAX_AGE }), staleTime: 6 * 3600_000 })

export const useRates = () =>
  useQuery({ queryKey: ['rates'], queryFn: () => fetchRates(), staleTime: 60_000, refetchInterval: 120_000 })

/**
 * Cotação em reais de cada moeda estrangeira (USD, EUR), para somar contas e lançamentos em moedas diferentes.
 * `enabled` evita a consulta enquanto não existe nenhuma conta em moeda estrangeira.
 */
export function useBrlRates(enabled = true) {
  const query = useQuery({ queryKey: ['rates', 'fx'], queryFn: () => fetchRates(['USD-BRL', 'EUR-BRL']), staleTime: 5 * 60_000, enabled })
  const rates = useMemo(() => {
    const map: Partial<Record<Currency, number>> = {}
    for (const r of query.data ?? []) if ((r.code === 'USD' || r.code === 'EUR') && Number.isFinite(r.bid) && r.bid > 0) map[r.code] = r.bid
    return map
  }, [query.data])
  return { rates, isLoading: query.isLoading && enabled, isError: query.isError, refetch: query.refetch }
}

export const useNews = (source: NewsSource) =>
  useQuery({ queryKey: ['news', source.id], queryFn: () => fetchNews(source), staleTime: 10 * 60_000 })

/**
 * Cotações valem 5 minutos no navegador. O proxy tira as cotações de um retrato do mercado inteiro (sem gastar a cota
 * da brapi), que vale 15 minutos para todos os usuários. A última cotação de cada ativo fica salva no aparelho: a tela
 * abre com ela e atualiza por trás (ver saved.ts).
 */
const QUOTE_STALE = 5 * 60_000

const isCrypto = (assetClass: AssetClass) => assetClass === 'crypto'
// Ações e FIIs vêm da B3 (proxy); cripto vem da AwesomeAPI. O provedor faz parte da chave do cache.
const quoteKey = (assetClass: AssetClass, ticker: string) =>
  ['quote', isCrypto(assetClass) ? 'crypto' : 'b3', ticker.trim().toUpperCase()] as const
const quoteFetcher = (assetClass: AssetClass, ticker: string) =>
  isCrypto(assetClass) ? fetchCryptoQuote(ticker) : fetchQuote(ticker)

/** Cotação de uma ação/FII da B3 (usada pela calculadora de preço justo). */
export const useQuote = (ticker: string, enabled = true) =>
  useQuery({
    ...savedQuery(quoteKey('stock', ticker), () => quoteFetcher('stock', ticker)),
    enabled: enabled && ticker.trim().length >= 4,
    staleTime: QUOTE_STALE,
  })

/**
 * Cotações de vários ativos, uma consulta por ativo distinto (comprar PETR4 duas vezes não gera
 * duas consultas). A falha de um ativo não derruba os demais. Chave do mapa: `assetKey(classe, código)`.
 */
export function useQuotes(assets: { ticker: string; assetClass: AssetClass }[]) {
  const unique = [...new Map(assets.map((a) => [assetKey(a.assetClass, a.ticker), a])).values()]
  const results = useQueries({
    queries: unique.map(({ assetClass, ticker }) => ({
      ...savedQuery(quoteKey(assetClass, ticker), () => quoteFetcher(assetClass, ticker)),
      staleTime: QUOTE_STALE,
    })),
  })
  const byAsset = new Map<string, (typeof results)[number]>()
  unique.forEach((a, i) => { const result = results[i]; if (result) byAsset.set(assetKey(a.assetClass, a.ticker), result) })
  return byAsset
}

/**
 * Série histórica do Banco Central desde o mês de `from` até hoje (CDI e Selic diários, IPCA mensal). Começar no dia 1º
 * deixa a chave estável (várias datas do mesmo mês dividem o cache) e o IPCA precisa do mês inteiro. Sem `from`, não busca.
 */
export function useSgsHistory(key: HistorySeries, from: string | undefined) {
  const today = todayIso()
  const start = from ? `${from.slice(0, 7)}-01` : undefined
  return useQuery({
    queryKey: ['bcb-history', key, start, today],
    queryFn: () => fetchSgsRange(SGS_HISTORY[key], start!, today),
    enabled: start !== undefined,
    staleTime: 12 * 3600_000,
  })
}

/** Fechamentos mensais do Ibovespa desde `from` (pelo proxy; o plano gratuito da brapi cobre só 3 meses). */
export function useIndexHistory(from: string | undefined) {
  const today = todayIso()
  const range = from ? historyRange(from, today) : undefined
  return useQuery({
    queryKey: ['index-history', 'IBOV', range, today],
    queryFn: () => fetchIndexHistory('IBOV', range!, today),
    enabled: range !== undefined,
    staleTime: 12 * 3600_000,
  })
}
