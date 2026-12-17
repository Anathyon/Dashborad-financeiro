import type { Transaction, TransactionType } from '@/db'
import { fromCents, toCents } from '@/lib/money'

/** Variação percentual de `previous` para `current`; null quando não há base (anterior zero). */
export const change = (current: number, previous: number): number | null =>
  previous > 0 ? ((current - previous) / previous) * 100 : null

/** Total por categoria de um tipo, em centavos. */
function centsByCategory(items: readonly Transaction[], type: TransactionType): Map<string, number> {
  const out = new Map<string, number>()
  for (const t of items) if (t.type === type) out.set(t.category, (out.get(t.category) ?? 0) + toCents(t.amount))
  return out
}

export interface CategoryRow {
  category: string
  value: number
  /** % do total do tipo no período */
  share: number
  /** mesmo tamanho de período, logo antes */
  previous: number
  /** mesmo período, um ano antes */
  lastYear: number
}

/**
 * Categorias de um tipo no período, com o período anterior e o mesmo período do ano passado ao lado.
 * Inclui as categorias que só existiam antes (valor 0 agora): "deixei de gastar com isso" também é informação.
 */
export function categoryComparison(
  type: TransactionType,
  current: readonly Transaction[],
  previous: readonly Transaction[],
  lastYear: readonly Transaction[],
): CategoryRow[] {
  const now = centsByCategory(current, type)
  const before = centsByCategory(previous, type)
  const ly = centsByCategory(lastYear, type)
  let total = 0
  for (const v of now.values()) total += v
  const names = new Set([...now.keys(), ...before.keys(), ...ly.keys()])
  return [...names]
    .map((category) => {
      const cents = now.get(category) ?? 0
      return {
        category,
        value: fromCents(cents),
        share: total > 0 ? (cents / total) * 100 : 0,
        previous: fromCents(before.get(category) ?? 0),
        lastYear: fromCents(ly.get(category) ?? 0),
      }
    })
    .sort((a, b) => b.value - a.value || b.previous - a.previous || a.category.localeCompare(b.category, 'pt-BR'))
}

/** Gastos por tag no período (um lançamento com duas tags conta nas duas). */
export function tagTotals(items: readonly Transaction[], type: TransactionType = 'expense') {
  const map = new Map<string, { cents: number; count: number }>()
  for (const t of items) {
    if (t.type !== type) continue
    for (const tag of t.tags ?? []) {
      const e = map.get(tag) ?? { cents: 0, count: 0 }
      map.set(tag, { cents: e.cents + toCents(t.amount), count: e.count + 1 })
    }
  }
  return [...map.entries()]
    .map(([tag, e]) => ({ tag, value: fromCents(e.cents), count: e.count }))
    .sort((a, b) => b.value - a.value || a.tag.localeCompare(b.tag, 'pt-BR'))
}

/** Os maiores lançamentos de um tipo (empate: o mais recente primeiro). */
export function largest(items: readonly Transaction[], type: TransactionType = 'expense', n = 10): Transaction[] {
  return items
    .filter((t) => t.type === type)
    .sort((a, b) => b.amount - a.amount || b.date.localeCompare(a.date))
    .slice(0, n)
}

export interface MonthTotals {
  key: string
  income: number
  expense: number
}

/** Receitas e despesas de cada mês pedido (yyyy-MM), numa passada só pelos lançamentos. */
export function totalsByMonth(items: readonly Transaction[], months: readonly string[]): MonthTotals[] {
  const sums = new Map(months.map((m) => [m, { income: 0, expense: 0 }]))
  for (const t of items) {
    const s = sums.get(t.date.slice(0, 7))
    if (s) s[t.type] += toCents(t.amount)
  }
  return months.map((key) => {
    const s = sums.get(key)!
    return { key, income: fromCents(s.income), expense: fromCents(s.expense) }
  })
}

export interface YearOverYearRow {
  /** 1–12 */
  month: number
  income: number
  expense: number
  previousIncome: number
  previousExpense: number
}

/** Os 12 meses de `year` lado a lado com os do ano anterior. */
export function yearOverYear(items: readonly Transaction[], year: number): YearOverYearRow[] {
  const keys = (y: number) => Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`)
  const now = totalsByMonth(items, keys(year))
  const before = totalsByMonth(items, keys(year - 1))
  return now.map((m, i) => ({ month: i + 1, income: m.income, expense: m.expense, previousIncome: before[i]!.income, previousExpense: before[i]!.expense }))
}
