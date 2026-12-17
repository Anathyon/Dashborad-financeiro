import type { Account, Recurring } from '@/db'
import { monthlyTotals } from './totals'

const rule = (p: Partial<Recurring>): Recurring => ({ id: 'r', type: 'expense', description: 'x', amount: 100, category: 'Outros', frequency: 'monthly', startDate: '2026-01-01', ...p })
const usd: Account = { id: 'usd', name: 'Wise', kind: 'checking', currency: 'USD', initialBalance: 0 }

describe('monthlyTotals', () => {
  it('normaliza para o mês: semanal × 52/12, anual ÷ 12', () => {
    const t = monthlyTotals([
      rule({ type: 'income', amount: 5000 }),
      rule({ frequency: 'yearly', amount: 1200 }),
      rule({ frequency: 'weekly', amount: 60 }),
    ], [], {}, '2026-12-15')
    expect(t.income).toBe(5000)
    expect(t.expense).toBe(360) // 1200/12 = 100 + 60 × 52/12 = 260
    expect(t.balance).toBe(4640)
  })
  it('ignora pausadas e encerradas', () => {
    const t = monthlyTotals([rule({ paused: true }), rule({ endDate: '2026-12-14' }), rule({ endDate: '2026-12-15' })], [], {}, '2026-12-15')
    expect(t.expense).toBe(100)
  })
  it('converte contas em moeda estrangeira e avisa quando falta a cotação', () => {
    const rules = [rule({ amount: 10, accountId: 'usd' }), rule({ id: 'r2', amount: 20 })]
    expect(monthlyTotals(rules, [usd], { USD: 5.5 }, '2026-12-15')).toMatchObject({ expense: 75, excluded: 0 })
    expect(monthlyTotals(rules, [usd], {}, '2026-12-15')).toMatchObject({ expense: 20, excluded: 1 })
  })
})
