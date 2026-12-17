import type { Transaction } from '@/db'
import { fromCents, toCents } from '@/lib/money'

export const monthKey = (isoDate: string) => isoDate.slice(0, 7)

/** Totais do período. A soma é feita em centavos inteiros: milhares de lançamentos não acumulam erro de centavos. */
export function totals(items: Transaction[]) {
  let income = 0
  let expense = 0
  for (const t of items) {
    if (t.type === 'income') income += toCents(t.amount)
    else expense += toCents(t.amount)
  }
  const balance = income - expense
  return { income: fromCents(income), expense: fromCents(expense), balance: fromCents(balance), savingsRate: income > 0 ? (balance / income) * 100 : 0 }
}

/** Últimos N meses (do mais antigo ao atual) com receitas e despesas. */
export function monthlySeries(items: Transaction[], months: number, now = new Date()) {
  const keys: string[] = []
  for (let k = months - 1; k >= 0; k--) {
    const d = new Date(now.getFullYear(), now.getMonth() - k, 1)
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  return keys.map((key) => {
    const { income, expense } = totals(items.filter((t) => monthKey(t.date) === key))
    return { key, income, expense }
  })
}

export function expensesByCategory(items: Transaction[]) {
  const map = new Map<string, number>() // em centavos
  for (const t of items) if (t.type === 'expense') map.set(t.category, (map.get(t.category) ?? 0) + toCents(t.amount))
  return [...map.entries()].map(([category, cents]) => ({ category, value: fromCents(cents) })).sort((a, b) => b.value - a.value)
}
