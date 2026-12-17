import { describe, expect, it } from 'vitest'
import type { Transaction } from '@/db'
import { categoryComparison, change, largest, tagTotals, totalsByMonth, yearOverYear } from './analysis'

let n = 0
const t = (type: Transaction['type'], amount: number, category: string, date: string, tags?: string[]): Transaction =>
  ({ id: String(n++), type, amount, category, date, description: `${category} ${amount}`, ...(tags ? { tags } : {}) })

describe('change', () => {
  it('variação em %, sem base quando o anterior é zero', () => {
    expect(change(150, 100)).toBe(50)
    expect(change(50, 100)).toBe(-50)
    expect(change(10, 0)).toBeNull()
    expect(change(0, 0)).toBeNull()
  })
})

describe('categoryComparison', () => {
  it('soma em centavos, calcula a participação e traz as categorias que só existiam antes', () => {
    const current = [t('expense', 0.1, 'Lazer', '2026-12-01'), t('expense', 0.2, 'Lazer', '2026-12-02'), t('expense', 0.7, 'Moradia', '2026-12-03'), t('income', 999, 'Salário', '2026-12-05')]
    const previous = [t('expense', 0.6, 'Moradia', '2026-11-03'), t('expense', 5, 'Saúde', '2026-11-04')]
    const lastYear = [t('expense', 1, 'Lazer', '2025-12-01')]
    expect(categoryComparison('expense', current, previous, lastYear)).toEqual([
      { category: 'Moradia', value: 0.7, share: 70, previous: 0.6, lastYear: 0 },
      { category: 'Lazer', value: 0.3, share: 30, previous: 0, lastYear: 1 },
      { category: 'Saúde', value: 0, share: 0, previous: 5, lastYear: 0 },
    ])
    expect(categoryComparison('income', current, previous, lastYear)).toEqual([{ category: 'Salário', value: 999, share: 100, previous: 0, lastYear: 0 }])
  })
})

describe('tagTotals', () => {
  it('soma os gastos de cada tag (um lançamento pode contar em duas)', () => {
    const items = [
      t('expense', 100, 'Lazer', '2026-12-01', ['viagem', 'ferias']),
      t('expense', 50, 'Transporte', '2026-12-02', ['viagem']),
      t('income', 70, 'Outros', '2026-12-03', ['viagem']),
    ]
    expect(tagTotals(items)).toEqual([
      { tag: 'viagem', value: 150, count: 2 },
      { tag: 'ferias', value: 100, count: 1 },
    ])
  })
})

describe('largest', () => {
  it('os maiores do tipo, empate pelo mais recente', () => {
    const items = [t('expense', 10, 'A', '2026-12-01'), t('expense', 30, 'B', '2026-12-02'), t('expense', 10, 'C', '2026-12-05'), t('income', 500, 'D', '2026-12-01')]
    expect(largest(items, 'expense', 2).map((x) => x.category)).toEqual(['B', 'C'])
  })
})

describe('totalsByMonth / yearOverYear', () => {
  const items = [
    t('income', 1000, 'Salário', '2026-01-05'), t('expense', 300.1, 'Moradia', '2026-01-10'), t('expense', 0.2, 'Lazer', '2026-01-11'),
    t('expense', 200, 'Moradia', '2025-01-10'), t('income', 900, 'Salário', '2025-12-05'), t('expense', 50, 'Lazer', '2024-06-01'),
  ]

  it('totais só dos meses pedidos', () => {
    expect(totalsByMonth(items, ['2025-12', '2026-01', '2026-02'])).toEqual([
      { key: '2025-12', income: 900, expense: 0 },
      { key: '2026-01', income: 1000, expense: 300.3 },
      { key: '2026-02', income: 0, expense: 0 },
    ])
  })

  it('os 12 meses do ano ao lado dos do ano anterior', () => {
    const rows = yearOverYear(items, 2026)
    expect(rows).toHaveLength(12)
    expect(rows[0]).toEqual({ month: 1, income: 1000, expense: 300.3, previousIncome: 0, previousExpense: 200 })
    expect(rows[11]).toEqual({ month: 12, income: 0, expense: 0, previousIncome: 900, previousExpense: 0 })
  })
})
