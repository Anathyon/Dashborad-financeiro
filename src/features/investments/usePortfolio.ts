import { useEffect, useMemo } from 'react'
import { useBrlRates, useQuotes, useSgsHistory } from '@/api/queries'
import { priceId, QUOTABLE_CLASSES, type Dividend, type Indexer, type Investment, type ManualPrice, type PortfolioSnapshot } from '@/db'
import { todayIso } from '@/lib/dates'
import { sumMoney } from '@/lib/money'
import { useCollection } from '@/lib/useCollection'
import { estimateFixedIncome, indexFactors } from './fixedIncome'
import { buildLedger, valuePosition } from './positions'

/** Data mais antiga entre as operações (de onde as séries históricas precisam começar). */
const firstDate = (ops: Investment[]) => ops.reduce<string | undefined>((min, op) => (!min || op.purchaseDate < min ? op.purchaseDate : min), undefined)

/**
 * Tudo o que as abas de investimentos usam: operações, proventos, preços informados, fotografias mensais e o valor de
 * cada posição (cotação > preço informado > estimativa da renda fixa > custo). Também grava a fotografia do mês.
 */
export function usePortfolio() {
  const ops = useCollection<Investment>('investments')
  const dividends = useCollection<Dividend>('dividends', 'date')
  const prices = useCollection<ManualPrice>('prices')
  const snapshots = useCollection<PortfolioSnapshot>('snapshots')
  const today = todayIso()

  const ledger = useMemo(() => buildLedger(ops.items), [ops.items])
  const { positions } = ledger
  const first = useMemo(() => firstDate(ops.items), [ops.items])

  const quotes = useQuotes(positions.filter((p) => QUOTABLE_CLASSES.has(p.assetClass)))
  const hasForeign = positions.some((p) => p.currency === 'USD')
  const fx = useBrlRates(hasForeign)

  // séries do Banco Central só para os indexadores que a carteira usa; todas começam na primeira operação (a mesma
  // chave de cache da aba de evolução, que compara com CDI e IPCA)
  const uses = (indexer: Indexer) => positions.some((p) => p.fixed?.indexer === indexer)
  const cdi = useSgsHistory('cdi', uses('cdi') ? first : undefined)
  const selic = useSgsHistory('selic', uses('selic') ? first : undefined)
  const ipca = useSgsHistory('ipca', uses('ipca') ? first : undefined)
  const factors = useMemo(() => indexFactors({ cdi: cdi.data, selic: selic.data, ipca: ipca.data }), [cdi.data, selic.data, ipca.data])
  const seriesError = [cdi, selic, ipca].find((q) => q.isError)

  const priceById = useMemo(() => new Map(prices.items.map((p) => [p.id, p])), [prices.items])

  const rows = positions.map((p) => {
    const quote = quotes.get(p.key)
    const manual = priceById.get(priceId(p.key))
    const estimate = p.fixed ? estimateFixedIncome(p.openBuys, p.fixed, factors, today) : null
    const valuation = valuePosition(p, { quote: quote?.data?.price, manual: manual?.price, estimate: estimate?.gross, usd: fx.rates.USD })
    return { p, quote, manual, estimate, ...valuation }
  })

  const totalCost = sumMoney(rows.map((r) => r.p.cost))
  const totalValue = sumMoney(rows.map((r) => r.value))
  const loading = ops.loading || dividends.loading || prices.loading
  /** tudo que pode mudar o valor já respondeu (cotações, dólar, séries): só então a fotografia do mês é gravada */
  const settled = !loading && [...quotes.values()].every((q) => !q.isPending) && !fx.isLoading && ![cdi, selic, ipca].some((q) => q.isFetching)

  // Fotografia do mês: no máximo uma gravação por dia (ou quando o custo muda, depois de uma operação nova).
  // O mês corrente do gráfico usa o valor ao vivo; a fotografia serve para os meses que já passaram.
  const snapRepo = snapshots.repo
  const month = today.slice(0, 7)
  const current = snapshots.items.find((s) => s.id === month)
  const needsSnapshot = settled && !snapshots.loading && positions.length > 0 && Number.isFinite(totalValue) && Number.isFinite(totalCost)
    && (!current || current.date !== today || current.cost !== totalCost)
  useEffect(() => {
    if (!needsSnapshot) return
    snapRepo.upsert(month, { cost: totalCost, value: totalValue, date: today }).catch(() => { /* tenta de novo na próxima visita */ })
  }, [needsSnapshot, snapRepo, month, totalCost, totalValue, today])

  return {
    today,
    ops,
    dividends,
    prices,
    snapshots,
    ledger,
    rows,
    quotes,
    fx,
    first,
    totalCost,
    totalValue,
    loading,
    error: ops.error ?? dividends.error ?? prices.error,
    seriesError: seriesError?.error ?? null,
    retrySeries: () => [cdi, selic, ipca].forEach((q) => { if (q.isError) void q.refetch() }),
  }
}

export type Portfolio = ReturnType<typeof usePortfolio>
export type PortfolioRow = Portfolio['rows'][number]
