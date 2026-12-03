import { useQueries, useQuery } from '@tanstack/react-query'
import { fetchQuote } from './brapi'
import { fetchSgsLatest, SGS } from './bcb'
import { fetchRates } from './currency'
import { fetchNews, type NewsSource } from './news'

// A política de retry (shouldRetry) é definida uma vez no QueryClient (App.tsx).

export const useIndicator = (key: keyof typeof SGS) =>
  useQuery({ queryKey: ['bcb', key], queryFn: () => fetchSgsLatest(SGS[key]), staleTime: 6 * 3600_000 })

export const useRates = () =>
  useQuery({ queryKey: ['rates'], queryFn: () => fetchRates(), staleTime: 60_000, refetchInterval: 120_000 })

export const useNews = (source: NewsSource) =>
  useQuery({ queryKey: ['news', source.id], queryFn: () => fetchNews(source), staleTime: 10 * 60_000 })

export const useQuote = (ticker: string, enabled = true) =>
  useQuery({
    queryKey: ['quote', ticker.toUpperCase()],
    queryFn: () => fetchQuote(ticker),
    enabled: enabled && ticker.trim().length >= 4,
    staleTime: 60_000,
  })

/** Cotações de vários ativos; a falha de um não derruba os demais. */
export function useQuotes(tickers: string[]) {
  return useQueries({
    queries: tickers.map((t) => ({
      queryKey: ['quote', t.toUpperCase()],
      queryFn: () => fetchQuote(t),
      staleTime: 60_000,
    })),
  })
}
