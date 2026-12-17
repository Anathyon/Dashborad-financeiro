import { addMonths, format, getDaysInMonth, parseISO } from 'date-fns'
import { addDaysIso, daysBetween } from '@/lib/dates'

/**
 * Fatores de correção entre duas datas: quanto R$ 1 aplicado em `from` vale em `to` num índice.
 * Todas as funções devolvem NaN quando não há dados para o período (nunca um "rendeu 0%" enganoso).
 */
export type Factor = (from: string, to: string) => number

/** Um ponto de uma série de taxas: a taxa do período em % (dia útil para CDI/Selic, mês para o IPCA). */
export interface RatePoint {
  /** ISO yyyy-MM-dd (nas séries mensais, o dia 1º do mês) */
  date: string
  value: number
}

/** Um preço de fechamento (ex.: Ibovespa no fim do mês). */
export interface PricePoint {
  date: string
  close: number
}

/** Primeiro índice cuja data é ≥ `date` (as séries estão em ordem crescente). */
function lowerBound(points: { date: string }[], date: string) {
  let lo = 0
  let hi = points.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (points[mid]!.date < date) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** Folga para o começo da série: uma aplicação de sábado só começa a render no primeiro dia útil, e há feriados longos. */
const START_SLACK_DAYS = 7

/**
 * Índice diário (CDI, Selic): produto de (1 + taxa do dia × pct) para cada dia útil em [from, to).
 * `pct` é o percentual do índice (110 = 110% do CDI). Produtos acumulados tornam cada consulta O(log n).
 */
export function dailyFactor(points: RatePoint[], pct = 100): Factor {
  const cum: number[] = [1]
  for (const p of points) cum.push(cum[cum.length - 1]! * (1 + (p.value / 100) * (pct / 100)))
  const first = points[0]?.date
  return (from, to) => {
    if (to <= from) return 1
    if (!first || first > addDaysIso(from, START_SLACK_DAYS)) return NaN
    return cum[lowerBound(points, to)]! / cum[lowerBound(points, from)]!
  }
}

const monthKey = (iso: string) => iso.slice(0, 7)
const nextMonthStart = (key: string) => format(addMonths(parseISO(`${key}-01`), 1), 'yyyy-MM-dd')

/**
 * Índice mensal (IPCA): cada mês entra proporcionalmente aos dias dentro do período. Os meses ainda não
 * divulgados usam a última taxa conhecida (uma projeção simples, como a dos bancos antes da divulgação).
 */
export function monthlyFactor(points: RatePoint[]): Factor {
  const byMonth = new Map(points.map((p) => [monthKey(p.date), p.value]))
  const firstMonth = points[0] ? monthKey(points[0].date) : undefined
  const last = points.at(-1)?.value
  return (from, to) => {
    if (to <= from) return 1
    if (!firstMonth || last === undefined || monthKey(from) < firstMonth) return NaN
    let factor = 1
    for (let key = monthKey(from); key <= monthKey(to); key = monthKey(nextMonthStart(key))) {
      const start = from > `${key}-01` ? from : `${key}-01`
      const end = to < nextMonthStart(key) ? to : nextMonthStart(key)
      const days = daysBetween(start, end)
      if (days <= 0) continue
      const rate = byMonth.get(key) ?? last
      factor *= (1 + rate / 100) ** (days / getDaysInMonth(parseISO(`${key}-01`)))
    }
    return factor
  }
}

/** Taxa anual fixa, por dias corridos (aproximação de dias úteis/252 sem o calendário de feriados). */
export const fixedFactor = (annualPct: number): Factor => (from, to) =>
  to <= from ? 1 : (1 + annualPct / 100) ** (daysBetween(from, to) / 365)

/** Tolerância antes do primeiro fechamento: os pontos são mensais, e uma compra no primeiro mês não tem fechamento anterior. */
const PRICE_SLACK_DAYS = 45

/** Um índice de preços (Ibovespa): fechamento mais recente até cada data. Muito antes do primeiro ponto, NaN. */
export function priceFactor(points: PricePoint[]): Factor {
  const at = (date: string) => {
    const i = lowerBound(points, date)
    const exact = points[i]
    if (exact && exact.date === date) return exact.close
    if (i > 0) return points[i - 1]!.close
    const firstPoint = points[0]
    return firstPoint && daysBetween(date, firstPoint.date) <= PRICE_SLACK_DAYS ? firstPoint.close : NaN
  }
  return (from, to) => (to <= from ? 1 : at(to) / at(from))
}

/** Combina dois fatores (IPCA + taxa: correção pela inflação vezes os juros reais). */
export const productFactor = (a: Factor, b: Factor): Factor => (from, to) => a(from, to) * b(from, to)
