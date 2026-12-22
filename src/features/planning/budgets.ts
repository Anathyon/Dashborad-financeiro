import type { Budget, Transaction } from '@/db'
import { fromCents, toCents } from '@/lib/money'

export type BudgetLevel = 'ok' | 'warning' | 'over'

/** A partir de quanto do limite o aviso de atenção aparece. */
export const WARNING_RATIO = 0.8

/** Estourado é passar do limite: gastar exatamente o limite ainda é atenção ("restam R$ 0,00"). */
export const budgetLevel = (ratio: number): BudgetLevel => (ratio > 1 ? 'over' : ratio >= WARNING_RATIO ? 'warning' : 'ok')

export interface BudgetRow {
  budget: Budget
  /** gasto no mês na categoria, em reais */
  spent: number
  /** limite − gasto: negativo quando estourou */
  remaining: number
  /** gasto ÷ limite (passa de 1 quando estoura) */
  ratio: number
  level: BudgetLevel
}

/** Despesas por categoria, em centavos. Receba só as despesas do mês, já em reais. */
export function spentByCategory(expenses: readonly Pick<Transaction, 'type' | 'category' | 'amount'>[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const t of expenses) if (t.type === 'expense') map.set(t.category, (map.get(t.category) ?? 0) + toCents(t.amount))
  return map
}

/**
 * Situação de cada orçamento no mês, dos mais consumidos para os menos. Se a mesma categoria tiver dois orçamentos
 * (criados em dois aparelhos), vale o mais antigo — a lista já chega ordenada por criação.
 */
export function budgetRows(budgets: readonly Budget[], monthExpenses: readonly Pick<Transaction, 'type' | 'category' | 'amount'>[]): BudgetRow[] {
  const spent = spentByCategory(monthExpenses)
  const seen = new Set<string>()
  const rows: BudgetRow[] = []
  for (const budget of budgets) {
    if (seen.has(budget.category)) continue
    seen.add(budget.category)
    const limitCents = toCents(budget.limit)
    const spentCents = spent.get(budget.category) ?? 0
    const ratio = limitCents > 0 ? spentCents / limitCents : 0
    rows.push({ budget, spent: fromCents(spentCents), remaining: fromCents(limitCents - spentCents), ratio, level: budgetLevel(ratio) })
  }
  return rows.sort((a, b) => b.ratio - a.ratio || a.budget.category.localeCompare(b.budget.category, 'pt-BR'))
}

/** Categorias com gasto no mês e sem orçamento, das mais gastas para as menos. */
export function unbudgeted(budgets: readonly Budget[], monthExpenses: readonly Pick<Transaction, 'type' | 'category' | 'amount'>[]): { category: string; spent: number }[] {
  const budgeted = new Set(budgets.map((b) => b.category))
  return [...spentByCategory(monthExpenses)]
    .filter(([category]) => !budgeted.has(category))
    .map(([category, cents]) => ({ category, spent: fromCents(cents) }))
    .sort((a, b) => b.spent - a.spent)
}

/** Soma dos limites e dos gastos das categorias orçadas. */
export function budgetTotals(rows: readonly BudgetRow[]) {
  let limit = 0
  let spent = 0
  for (const r of rows) { limit += toCents(r.budget.limit); spent += toCents(r.spent) }
  return { limit: fromCents(limit), spent: fromCents(spent) }
}
