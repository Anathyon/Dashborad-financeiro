import type { Account, Transaction } from '@/db'
import { toBrl, type Currency } from '@/lib/money'

/**
 * Lançamentos de contas em moeda estrangeira convertidos para reais pela cotação de hoje, para os totais
 * (receitas, despesas, orçamentos...) poderem somar tudo. É uma aproximação: o câmbio do dia do lançamento
 * não é guardado. Sem cotação disponível o lançamento fica de fora e `excluded` diz quantos foram.
 */
export function toBrlTransactions(items: Transaction[], accounts: Account[], rates: Partial<Record<Currency, number>>) {
  const currencyById = new Map(accounts.map((a) => [a.id, a.currency]))
  const out: Transaction[] = []
  let excluded = 0
  for (const t of items) {
    const currency = (t.accountId && currencyById.get(t.accountId)) || 'BRL'
    if (currency === 'BRL') { out.push(t); continue }
    const amount = toBrl(t.amount, currency, rates)
    if (Number.isNaN(amount)) excluded++
    else out.push({ ...t, amount })
  }
  return { items: out, excluded }
}
