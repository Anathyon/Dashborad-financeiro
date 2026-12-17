import { simulateFinancing } from './financing'
import { equivalentCdbPercent, irRateByDays, projectFixedIncome } from './fixed-income'
import { monthsToTarget, requiredWealth } from './independence'

describe('financiamento', () => {
  it('SAC: amortização constante e saldo final zero', () => {
    const r = simulateFinancing({ principal: 120000, annualRate: 10, months: 120, system: 'sac' })
    expect(r.installments[0]!.amortization).toBeCloseTo(1000, 6)
    expect(r.installments.at(-1)!.balance).toBeCloseTo(0, 6)
    expect(r.installments[0]!.payment).toBeGreaterThan(r.installments.at(-1)!.payment)
  })
  it('Price: parcelas iguais e saldo final zero', () => {
    const r = simulateFinancing({ principal: 100000, annualRate: 12, months: 60, system: 'price' })
    expect(r.installments[0]!.payment).toBeCloseTo(r.installments.at(-1)!.payment, 6)
    expect(r.installments.at(-1)!.balance).toBeCloseTo(0, 4)
  })
  it('juros zero divide o principal igualmente', () => {
    const r = simulateFinancing({ principal: 1200, annualRate: 0, months: 12, system: 'price' })
    expect(r.totalInterest).toBeCloseTo(0, 6)
  })
})

describe('independência financeira', () => {
  it('patrimônio necessário: R$ 5 mil/mês a 6% real → R$ 1 milhão', () => {
    expect(requiredWealth(5000, 6)).toBeCloseTo(1_000_000, 6)
  })
  it('sem retorno real positivo não há patrimônio calculável', () => {
    expect(requiredWealth(5000, 0)).toBeNull()
  })
  it('já atingiu a meta → 0 meses', () => {
    expect(monthsToTarget({ current: 10, monthlyContribution: 0, realAnnualRatePct: 5, target: 5 })).toBe(0)
  })
  it('sem aporte nem rendimento → null', () => {
    expect(monthsToTarget({ current: 0, monthlyContribution: 0, realAnnualRatePct: 5, target: 100 })).toBeNull()
  })
})

describe('renda fixa', () => {
  it('tabela regressiva de IR', () => {
    expect([100, 300, 500, 800].map(irRateByDays)).toEqual([22.5, 20, 17.5, 15])
  })
  it('LCI isenta rende o bruto', () => {
    const r = projectFixedIncome({ amount: 1000, days: 365, cdiAnnualPct: 10, percentOfCdi: 100, taxable: false })
    expect(r.net).toBeCloseTo(1100, 6)
    expect(r.ir).toBe(0)
  })
  it('CDB desconta IR sobre o lucro', () => {
    const r = projectFixedIncome({ amount: 1000, days: 365, cdiAnnualPct: 10, percentOfCdi: 100, taxable: true })
    expect(r.ir).toBeCloseTo(17.5, 6)
    expect(r.net).toBeCloseTo(1082.5, 6)
  })
  it('equivalência LCI → CDB', () => {
    expect(equivalentCdbPercent(85, 800)).toBeCloseTo(100, 6)
  })
})
