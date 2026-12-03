import { annualToMonthly, simulateCompound } from './compound-interest'

describe('simulateCompound', () => {
  it('sem aportes, 12% a.a. por 1 ano rende 12%', () => {
    const pts = simulateCompound({ initial: 1000, monthlyContribution: 0, annualRate: 12, years: 1 })
    expect(pts.at(-1)!.balance).toBeCloseTo(1120, 6)
  })
  it('taxa zero apenas soma os aportes', () => {
    const pts = simulateCompound({ initial: 100, monthlyContribution: 50, annualRate: 0, years: 1 })
    expect(pts.at(-1)!.balance).toBeCloseTo(700, 6)
    expect(pts.at(-1)!.interest).toBeCloseTo(0, 6)
  })
  it('converte taxa anual em mensal equivalente', () => {
    expect(Math.pow(1 + annualToMonthly(10), 12)).toBeCloseTo(1.1, 10)
  })
})
