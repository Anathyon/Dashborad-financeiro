import type { Account, Recurring } from '@/db'
import { fromCents, toBrl, toCents, type Currency } from '@/lib/money'
import { isRunning, OCCURRENCES_PER_MONTH } from './schedule'

/**
 * Quanto as recorrências em andamento movimentam por mês, em reais (semanal = 52/12 vezes, anual = 1/12).
 * Contas em dólar/euro entram pela cotação de hoje; sem cotação a recorrência fica de fora e `excluded` diz quantas.
 */
export function monthlyTotals(rules: readonly Recurring[], accounts: readonly Account[], rates: Partial<Record<Currency, number>>, today: string) {
  const currencyById = new Map(accounts.map((a) => [a.id, a.currency]))
  let income = 0
  let expense = 0
  let excluded = 0
  for (const r of rules) {
    if (!isRunning(r, today)) continue
    const brl = toBrl(r.amount, (r.accountId && currencyById.get(r.accountId)) || 'BRL', rates)
    if (Number.isNaN(brl)) { excluded++; continue }
    const perMonth = toCents(brl) * OCCURRENCES_PER_MONTH[r.frequency]
    if (r.type === 'income') income += perMonth
    else expense += perMonth
  }
  return { income: fromCents(Math.round(income)), expense: fromCents(Math.round(expense)), balance: fromCents(Math.round(income) - Math.round(expense)), excluded }
}
