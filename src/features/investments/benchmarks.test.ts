import type { Dividend, Investment } from '@/db'
import { benchmarkValue, flowSummary, portfolioFlows } from './benchmarks'
import { fixedFactor } from './rates'

const op = (p: Partial<Investment>): Investment => ({ id: Math.random().toString(36), ticker: 'PETR4', assetClass: 'stock', quantity: 10, averagePrice: 100, purchaseDate: '2025-01-01', ...p })
const div = (p: Partial<Dividend>): Dividend => ({ id: Math.random().toString(36), ticker: 'PETR4', kind: 'dividend', amount: 50, date: '2025-06-01', ...p })

describe('portfolioFlows', () => {
  it('compras entram, vendas e proventos saem, em ordem de data', () => {
    const flows = portfolioFlows(
      [op({ purchaseDate: '2025-03-01', kind: 'sell', quantity: 5, averagePrice: 120, fees: 2 }), op({ fees: 5 })],
      [div({})],
    )
    expect(flows).toEqual([
      { date: '2025-01-01', amount: 1005 },
      { date: '2025-03-01', amount: -598 },
      { date: '2025-06-01', amount: -50 },
    ])
  })
})

describe('benchmarkValue', () => {
  it('cada fluxo rende no índice da data dele até hoje', () => {
    const flows = [{ date: '2025-01-01', amount: 1000 }, { date: '2025-07-02', amount: -500 }]
    const expected = Math.round((1000 * 1.1 - 500 * 1.1 ** (183 / 365)) * 100) / 100
    expect(benchmarkValue(flows, fixedFactor(10), '2026-01-01')).toBe(expected)
  })
  it('sem dados do índice: null', () => {
    expect(benchmarkValue([{ date: '2025-01-01', amount: 1 }], () => NaN, '2026-01-01')).toBeNull()
  })
})

describe('flowSummary', () => {
  it('ganho total = valor atual + retiradas − aportes', () => {
    expect(flowSummary([{ date: 'a', amount: 1000 }, { date: 'b', amount: -200 }], 900)).toEqual({ invested: 1000, withdrawn: 200, gain: 100 })
  })
})
