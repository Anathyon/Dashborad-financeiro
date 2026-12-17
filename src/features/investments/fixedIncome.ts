import type { Indexer } from '@/db'
import { daysBetween } from '@/lib/dates'
import { roundMoney, sumMoney } from '@/lib/money'
import type { FixedTerms, OpenBuy } from './positions'
import { dailyFactor, fixedFactor, monthlyFactor, productFactor, type Factor, type RatePoint } from './rates'

/**
 * IR da renda fixa pela tabela regressiva (dias corridos desde a aplicação). Valores da Lei 11.033/2004; a MP 1.303/2025,
 * que mudaria a tabela, perdeu a validade em out/2025. É uma estimativa: confira a regra vigente.
 */
export const REGRESSIVE_TABLE: readonly (readonly [maxDays: number, pct: number])[] = [
  [180, 22.5],
  [360, 20],
  [720, 17.5],
  [Infinity, 15],
]

export const regressiveRate = (days: number) => REGRESSIVE_TABLE.find(([max]) => days <= max)![1]

export interface IndexSeries {
  cdi?: RatePoint[]
  selic?: RatePoint[]
  ipca?: RatePoint[]
}

/** Quais séries do Banco Central a renda fixa da carteira precisa. */
export const seriesFor = (indexer: Indexer): (keyof IndexSeries)[] =>
  indexer === 'cdi' ? ['cdi'] : indexer === 'selic' ? ['selic'] : indexer === 'ipca' ? ['ipca'] : []

/** Fábrica de fatores por indexador e taxa, com cache (o CDI a 100% e a 110% são acumulados uma vez cada). */
export function indexFactors(series: IndexSeries) {
  const cache = new Map<string, Factor | null>()
  return (indexer: Indexer, rate: number): Factor | null => {
    const key = `${indexer}:${rate}`
    if (!cache.has(key)) {
      const make = (): Factor | null => {
        switch (indexer) {
          case 'pre': return fixedFactor(rate)
          case 'cdi': return series.cdi ? dailyFactor(series.cdi, rate) : null
          case 'selic': return series.selic ? dailyFactor(series.selic, rate) : null
          case 'ipca': return series.ipca ? productFactor(monthlyFactor(series.ipca), fixedFactor(rate)) : null
        }
      }
      cache.set(key, make())
    }
    return cache.get(key)!
  }
}

export interface FixedIncomeEstimate {
  /** valor bruto estimado */
  gross: number
  /** IR estimado se resgatasse hoje (zero quando isento) */
  tax: number
  net: number
  /** até quando rendeu: hoje, ou o vencimento se ele já passou */
  through: string
}

/**
 * Valor estimado de uma aplicação de renda fixa: cada compra em aberto corrigida pelo indexador desde a data dela
 * (o IR de cada uma usa o próprio prazo). Depois do vencimento para de render. null quando faltam dados do índice.
 * Não considera IOF (resgates em menos de 30 dias) nem as taxas de custódia.
 */
export function estimateFixedIncome(buys: OpenBuy[], terms: FixedTerms, factors: ReturnType<typeof indexFactors>, today: string): FixedIncomeEstimate | null {
  const factor = factors(terms.indexer, terms.rate)
  if (!factor || buys.length === 0) return null
  const through = terms.maturityDate && terms.maturityDate < today ? terms.maturityDate : today
  let gross = 0
  let tax = 0
  for (const b of buys) {
    const f = factor(b.date, through)
    if (!Number.isFinite(f)) return null
    const value = roundMoney(b.cost * f)
    const gain = value - b.cost
    gross = sumMoney([gross, value])
    if (!terms.taxExempt && gain > 0) tax = sumMoney([tax, roundMoney((gain * regressiveRate(daysBetween(b.date, through))) / 100)])
  }
  return { gross, tax, net: sumMoney([gross, -tax]), through }
}

const rateFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

/** "110% do CDI", "IPCA + 6,2%", "12,5% ao ano", "100% da Selic", com o vencimento e a isenção quando houver. */
export function describeTerms(t: FixedTerms): string {
  const r = rateFormat.format(t.rate)
  const base = t.indexer === 'pre' ? `${r}% ao ano` : t.indexer === 'cdi' ? `${r}% do CDI` : t.indexer === 'selic' ? `${r}% da Selic` : `IPCA + ${r}%`
  const due = t.maturityDate ? ` · vence ${t.maturityDate.split('-').reverse().join('/')}` : ''
  return `${base}${due}${t.taxExempt ? ' · isento de IR' : ''}`
}
