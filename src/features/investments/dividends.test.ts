import type { Dividend } from '@/db'
import { dividendsByMonth, dividendsByTicker, dividendTotals, yieldOnCost } from './dividends'

const div = (p: Partial<Dividend>): Dividend => ({ id: Math.random().toString(36), ticker: 'PETR4', kind: 'dividend', amount: 10, date: '2026-12-01', ...p })

describe('proventos', () => {
  const list = [
    div({ amount: 10.1, date: '2026-12-10' }),
    div({ ticker: 'hglg11', kind: 'income', amount: 20.2, date: '2026-01-15' }),
    div({ amount: 30, date: '2025-12-16' }), // exatamente 12 meses antes: fora dos últimos 12
    div({ amount: 5, date: '2025-12-17' }),
  ]
  it('totais de 12 meses, do ano e geral', () => {
    expect(dividendTotals(list, '2026-12-16')).toEqual({ last12: 35.3, thisYear: 30.3, all: 65.3 })
  })
  it('por mês com zeros e por ativo (sem diferenciar caixa)', () => {
    expect(dividendsByMonth(list, ['2026-11', '2026-12'])).toEqual([{ key: '2026-11', amount: 0 }, { key: '2026-12', amount: 10.1 }])
    expect(dividendsByTicker([...list, div({ ticker: 'HGLG11', amount: 1 })], '2026-01-01')).toEqual([{ ticker: 'HGLG11', amount: 21.2 }, { ticker: 'PETR4', amount: 10.1 }])
  })
  it('rendimento sobre o custo', () => {
    expect(yieldOnCost(60, 1000)).toBe(6)
    expect(yieldOnCost(60, 0)).toBeNull()
  })
})
