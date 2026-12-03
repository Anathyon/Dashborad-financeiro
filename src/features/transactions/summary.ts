import type { Transaction } from '@/db'

export const monthKey = (isoDate: string) => isoDate.slice(0, 7)

export function totals(items: Transaction[]) {
  let income = 0
  let expense = 0
  for (const t of items) {
    if (t.type === 'income') income += t.amount
    else expense += t.amount
  }
  return { income, expense, balance: income - expense, savingsRate: income > 0 ? ((income - expense) / income) * 100 : 0 }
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
  const map = new Map<string, number>()
  for (const t of items) if (t.type === 'expense') map.set(t.category, (map.get(t.category) ?? 0) + t.amount)
  return [...map.entries()].map(([category, value]) => ({ category, value })).sort((a, b) => b.value - a.value)
}
