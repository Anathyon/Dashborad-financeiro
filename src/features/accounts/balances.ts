import type { Account, Transaction, Transfer } from '@/db'
import { fromCents, toBrl, toCents, type Currency } from '@/lib/money'

/**
 * Saldo de cada conta, na moeda da conta: saldo inicial + receitas − despesas + transferências recebidas −
 * transferências enviadas. Lançamentos sem conta (ou de uma conta que não existe mais) não entram em nenhum saldo.
 * Em cartão de crédito o saldo é negativo quando há dívida.
 */
export function accountBalances(accounts: Account[], transactions: Transaction[], transfers: Transfer[]): Map<string, number> {
  const cents = new Map(accounts.map((a) => [a.id, toCents(a.initialBalance)]))
  const add = (id: string | undefined, delta: number) => {
    if (id === undefined) return
    const current = cents.get(id)
    if (current !== undefined) cents.set(id, current + delta)
  }
  for (const t of transactions) add(t.accountId, t.type === 'income' ? toCents(t.amount) : -toCents(t.amount))
  for (const tr of transfers) {
    add(tr.fromAccountId, -toCents(tr.amount))
    add(tr.toAccountId, toCents(tr.toAmount ?? tr.amount))
  }
  return new Map([...cents].map(([id, c]) => [id, fromCents(c)]))
}

export interface NetWorth {
  /** soma dos saldos positivos, em reais */
  assets: number
  /** soma das dívidas (saldos negativos), em reais e positiva */
  debts: number
  total: number
  /** há conta em moeda estrangeira sem cotação disponível: o total está incompleto */
  incomplete: boolean
}

/** Patrimônio em contas, em reais. Contas arquivadas ficam de fora. */
export function netWorth(accounts: Account[], balances: Map<string, number>, ratesToBrl: Partial<Record<Currency, number>>): NetWorth {
  let assets = 0
  let debts = 0
  let incomplete = false
  for (const a of accounts) {
    if (a.archived) continue
    const inBrl = toBrl(balances.get(a.id) ?? 0, a.currency, ratesToBrl)
    if (Number.isNaN(inBrl)) { incomplete = true; continue }
    if (inBrl >= 0) assets += toCents(inBrl)
    else debts += -toCents(inBrl)
  }
  return { assets: fromCents(assets), debts: fromCents(debts), total: fromCents(assets - debts), incomplete }
}

/** Contas visíveis nos formulários (as arquivadas só aparecem na lista de contas). */
export const activeAccounts = (accounts: Account[]) => accounts.filter((a) => !a.archived)
