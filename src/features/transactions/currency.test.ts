import type { Account, Transaction } from '@/db'
import { toBrlTransactions } from './currency'

const account = (p: Partial<Account> & { id: string }): Account => ({ name: p.id, kind: 'checking', currency: 'BRL', initialBalance: 0, ...p })
const tx = (p: Partial<Transaction>): Transaction => ({ id: Math.random().toString(36), type: 'expense', description: 'x', amount: 10, category: 'Outros', date: '2026-12-01', ...p })

describe('toBrlTransactions', () => {
  const accounts = [account({ id: 'brl' }), account({ id: 'usd', currency: 'USD' }), account({ id: 'eur', currency: 'EUR' })]

  it('mantém reais e lançamentos sem conta como estão e converte os de moeda estrangeira', () => {
    const { items, excluded } = toBrlTransactions(
      [tx({ amount: 10 }), tx({ accountId: 'brl', amount: 20 }), tx({ accountId: 'usd', amount: 100 }), tx({ accountId: 'conta-apagada', amount: 5 })],
      accounts, { USD: 5.5 },
    )
    expect(items.map((t) => t.amount)).toEqual([10, 20, 550, 5])
    expect(excluded).toBe(0)
  })
  it('sem cotação o lançamento sai dos totais e é contado', () => {
    const { items, excluded } = toBrlTransactions([tx({ accountId: 'eur', amount: 100 }), tx({ amount: 1 })], accounts, { USD: 5.5 })
    expect(items).toHaveLength(1)
    expect(excluded).toBe(1)
  })
  it('não altera os lançamentos originais', () => {
    const original = tx({ accountId: 'usd', amount: 100 })
    toBrlTransactions([original], accounts, { USD: 5.5 })
    expect(original.amount).toBe(100)
  })
})
