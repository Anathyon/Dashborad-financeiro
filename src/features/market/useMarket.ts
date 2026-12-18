import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { browseAssets, fetchAsset, fetchHistory, isSearchable, searchAssets, type BrowseCategory, type BrowseSort, type ChartRange } from '@/api/market'
import { savedQuery } from '@/api/saved'
import type { Investment, WatchItem } from '@/db'
import { HttpError, shouldRetry } from '@/lib/http'
import { buildLedger } from '@/features/investments/positions'
import { useCollection } from '@/lib/useCollection'

/** O mesmo formato que o proxy aceita: letras maiúsculas e números, de 4 a 10. */
export const normalizeTicker = (ticker: string) => ticker.trim().toUpperCase()
export const isTicker = (ticker: string) => /^[A-Z0-9]{4,10}$/.test(ticker)

const HOUR = 3600_000

/**
 * A brapi atende uma consulta por vez: o proxy já espera e repete, mas se duas instâncias dele colidirem o 429 chega
 * aqui. Uma nova tentativa, alguns segundos depois, costuma passar. Os demais erros seguem a regra geral.
 */
const marketRetry = (failures: number, error: unknown) =>
  error instanceof HttpError && error.status === 429 ? failures < 1 : shouldRetry(failures, error)
const marketRetryDelay = (failures: number) => 2500 * (failures + 1)

/**
 * Fundamentos, proventos e resultados (mudam pouco: o proxy guarda por 6 horas). Ficam salvos no aparelho, como o
 * histórico e o explorador: a página abre com o último dado visto e atualiza por trás (ver saved.ts).
 */
export function useAsset(ticker: string) {
  const code = normalizeTicker(ticker)
  return useQuery({ ...savedQuery(['asset', code], () => fetchAsset(code)), enabled: isTicker(code), staleTime: 6 * HOUR, retry: marketRetry, retryDelay: marketRetryDelay })
}

/** Histórico de preços. Ao trocar o período, o gráfico anterior fica na tela até o novo chegar (só do mesmo ativo). */
export function useAssetHistory(ticker: string, range: ChartRange, enabled = true) {
  const code = normalizeTicker(ticker)
  const daily = range !== '5y' && range !== 'max'
  return useQuery({
    ...savedQuery(['asset-history', code, range], () => fetchHistory(code, range)),
    enabled: enabled && isTicker(code),
    staleTime: daily ? HOUR / 2 : 6 * HOUR,
    retry: marketRetry,
    retryDelay: marketRetryDelay,
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === code ? previous : undefined),
  })
}

/** O valor só muda depois de `ms` sem alterações (a busca não dispara uma consulta por tecla). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return debounced
}

/** Busca por código ou nome; `pending` cobre também a espera da digitação. */
export function useAssetSearch(text: string) {
  const q = text.trim().replace(/\s+/g, ' ')
  const debounced = useDebounced(q)
  const query = useQuery({
    queryKey: ['asset-search', debounced.toUpperCase()],
    queryFn: () => searchAssets(debounced),
    enabled: isSearchable(debounced),
    staleTime: HOUR,
  })
  return { ...query, searchable: isSearchable(q), typing: q !== debounced }
}

/** Explorador do mercado: categoria, ordem e página. A página anterior fica até a nova chegar. */
export const useBrowse = (category: BrowseCategory, sort: BrowseSort, page: number) =>
  useQuery({
    ...savedQuery(['browse', category, sort, page], () => browseAssets(category, sort, page)),
    staleTime: 10 * 60_000,
    placeholderData: keepPreviousData,
  })

/** Favoritos do usuário (sempre na área pessoal), com o preço-alvo de cada um. Id do documento = código do ativo. */
export function useWatchlist() {
  const { items, loading, error, repo } = useCollection<WatchItem>('watchlist')
  const sorted = useMemo(() => [...items].sort((a, b) => a.id.localeCompare(b.id)), [items])
  const has = useMemo(() => new Set(items.map((i) => i.id)), [items])
  return {
    items: sorted,
    loading,
    error,
    isFavorite: (ticker: string) => has.has(normalizeTicker(ticker)),
    add: (ticker: string) => (has.has(normalizeTicker(ticker)) ? Promise.resolve() : repo.create(normalizeTicker(ticker), {})),
    remove: (ticker: string) => repo.remove(normalizeTicker(ticker)),
    /** cria o favorito com o alvo, ou troca o alvo de um favorito que já existe */
    saveTarget: (ticker: string, target: number, direction: 'above' | 'below') => {
      const code = normalizeTicker(ticker)
      return has.has(code) ? repo.update(code, { target, direction }) : repo.create(code, { target, direction })
    },
    /** sem alvo (undefined) remove o alerta */
    setTarget: (ticker: string, target: number | undefined, direction: 'above' | 'below' | undefined) =>
      repo.update(normalizeTicker(ticker), { target, direction }),
  }
}

/** A posição da pessoa neste ativo (ação ou FII da carteira pessoal), para a página do ativo. */
export function usePosition(ticker: string) {
  const ops = useCollection<Investment>('investments')
  const position = useMemo(
    () => buildLedger(ops.items).positions.find((p) => p.ticker === ticker && (p.assetClass === 'stock' || p.assetClass === 'fii') && p.quantity > 0),
    [ops.items, ticker],
  )
  return { position, loading: ops.loading }
}
