import type { Dividend } from '@/db'
import { addMonthsIso } from '@/lib/dates'
import { sumMoney } from '@/lib/money'

/** Proventos recebidos nos 12 meses até hoje (inclusive), no ano corrente e no total. */
export function dividendTotals(dividends: Dividend[], today: string) {
  const since = addMonthsIso(today, -12)
  const year = today.slice(0, 4)
  const amount = (list: Dividend[]) => sumMoney(list.map((d) => d.amount))
  return {
    last12: amount(dividends.filter((d) => d.date > since && d.date <= today)),
    thisYear: amount(dividends.filter((d) => d.date.startsWith(`${year}-`) && d.date <= today)),
    all: amount(dividends),
  }
}

/** Total por mês (meses sem provento entram com zero, para o gráfico não pular meses). */
export function dividendsByMonth(dividends: Dividend[], months: string[]) {
  const byMonth = new Map<string, number>()
  for (const d of dividends) byMonth.set(d.date.slice(0, 7), sumMoney([byMonth.get(d.date.slice(0, 7)) ?? 0, d.amount]))
  return months.map((key) => ({ key, amount: byMonth.get(key) ?? 0 }))
}

/** Total por ativo desde uma data (inclusive), maiores primeiro. */
export function dividendsByTicker(dividends: Dividend[], since = '') {
  const map = new Map<string, number>()
  for (const d of dividends) {
    if (d.date < since) continue
    const ticker = d.ticker.trim().toUpperCase()
    map.set(ticker, sumMoney([map.get(ticker) ?? 0, d.amount]))
  }
  return [...map.entries()].map(([ticker, amount]) => ({ ticker, amount })).sort((a, b) => b.amount - a.amount || a.ticker.localeCompare(b.ticker))
}

/** Rendimento sobre o custo: proventos de 12 meses ÷ quanto custou a carteira (null sem custo). */
export const yieldOnCost = (last12: number, cost: number) => (cost > 0 ? (last12 / cost) * 100 : null)
