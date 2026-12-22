import type { Account, Transaction, Transfer } from '@/db'
import { accountBalances } from '@/features/accounts/balances'
import { toBrl, type Currency } from '@/lib/money'

/** Saldo de cada conta em reais (contas em dólar/euro pela cotação de hoje; sem cotação a conta fica de fora). */
export function accountsInBrl(accounts: readonly Account[], transactions: readonly Transaction[], transfers: readonly Transfer[], rates: Partial<Record<Currency, number>>, asOf?: string) {
  const balances = accountBalances([...accounts], [...transactions], [...transfers], asOf)
  const map = new Map<string, number>()
  for (const a of accounts) {
    const brl = toBrl(balances.get(a.id) ?? 0, a.currency, rates)
    if (!Number.isNaN(brl)) map.set(a.id, brl)
  }
  return map
}
