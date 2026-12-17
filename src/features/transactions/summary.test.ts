import type { Transaction } from '@/db'
import { expensesByCategory, monthlySeries, totals } from './summary'

const tx = (p: Partial<Transaction>): Transaction => ({ id: '1', type: 'expense', description: '', amount: 0, category: 'Outros', date: '2026-12-01', ...p })

describe('summary', () => {
  const items = [
    tx({ type: 'income', amount: 5000, date: '2026-12-05' }),
    tx({ amount: 1000, category: 'Moradia', date: '2026-12-06' }),
    tx({ amount: 500, category: 'Lazer', date: '2026-11-10' }),
    tx({ amount: 250, category: 'Moradia', date: '2026-12-10' }),
  ]
  it('calcula totais e taxa de poupança', () => {
    const t = totals(items.filter((i) => i.date.startsWith('2026-12')))
    expect(t).toMatchObject({ income: 5000, expense: 1250, balance: 3750 })
    expect(t.savingsRate).toBeCloseTo(75, 6)
  })
  it('série mensal cruza virada de ano', () => {
    const s = monthlySeries(items, 3, new Date(2026, 11, 15))
    expect(s.map((m) => m.key)).toEqual(['2026-10', '2026-11', '2026-12'])
    expect(s[1]!.expense).toBe(500)
  })
  it('agrupa despesas por categoria em ordem decrescente', () => {
    expect(expensesByCategory(items)[0]).toEqual({ category: 'Moradia', value: 1250 })
  })
  it('soma em centavos: milhares de lançamentos não acumulam erro de ponto flutuante', () => {
    const many = Array.from({ length: 10_000 }, (_, i) => tx({ id: String(i), amount: 0.07, category: 'Lazer' }))
    expect(totals(many).expense).toBe(700) // em ponto flutuante simples: 700.0000000000212
    expect(expensesByCategory(many)).toEqual([{ category: 'Lazer', value: 700 }])
    expect(totals([tx({ type: 'income', amount: 0.3 }), tx({ amount: 0.1 }), tx({ amount: 0.2 })]).balance).toBe(0)
  })
})
