import { simulateCompound } from '@/features/calculators/lib/compound-interest'
import { goalCurrent, goalProgress, requiredMonthlyContribution, simulatorLink } from './goals'

describe('requiredMonthlyContribution', () => {
  it('sem rendimento é a falta dividida pelos meses (arredondada para cima)', () => {
    expect(requiredMonthlyContribution({ current: 1000, target: 4000, months: 12, annualRatePct: 0 })).toBe(250)
    expect(requiredMonthlyContribution({ current: 0, target: 100, months: 3, annualRatePct: 0 })).toBe(33.34)
  })
  it('com rendimento o aporte é menor, e pagá-lo chega na meta (conferido com o simulador de juros compostos)', () => {
    const p = { current: 5000, target: 50_000, months: 60, annualRatePct: 10 }
    const pmt = requiredMonthlyContribution(p)
    expect(pmt).toBeLessThan((p.target - p.current) / p.months)
    const final = simulateCompound({ initial: p.current, monthlyContribution: pmt, annualRate: p.annualRatePct, years: 5 }).at(-1)!.balance
    expect(final).toBeGreaterThanOrEqual(p.target)
    expect(final - p.target).toBeLessThan(pmt) // e não passa de um aporte além da meta
  })
  it('zero quando o saldo atual, rendendo, já chega lá', () => {
    expect(requiredMonthlyContribution({ current: 10_000, target: 10_500, months: 24, annualRatePct: 10 })).toBe(0)
    expect(requiredMonthlyContribution({ current: 600, target: 500, months: 6, annualRatePct: 0 })).toBe(0)
  })
  it('um mês: precisa de tudo o que falta', () => {
    expect(requiredMonthlyContribution({ current: 100, target: 1100, months: 1, annualRatePct: 0 })).toBe(1000)
  })
})

describe('goalProgress', () => {
  const goal = { targetAmount: 12_000, targetDate: '2027-12-15' as string | undefined, annualReturnPct: undefined as number | undefined }
  it('calcula progresso, falta, meses e aporte necessário', () => {
    const g = goalProgress(goal, 3000, '2026-12-15')
    expect(g).toMatchObject({ current: 3000, ratio: 0.25, remaining: 9000, achieved: false, overdue: false, monthsLeft: 12, requiredMonthly: 750 })
  })
  it('atingida: sem aporte necessário e progresso limitado a 100%', () => {
    expect(goalProgress(goal, 15_000, '2026-12-15')).toMatchObject({ ratio: 1, remaining: 0, achieved: true, overdue: false })
    expect(goalProgress(goal, 15_000, '2026-12-15').requiredMonthly).toBeUndefined()
  })
  it('prazo vencido e não atingida: atrasada', () => {
    expect(goalProgress({ ...goal, targetDate: '2026-11-30' }, 1000, '2026-12-15')).toMatchObject({ overdue: true, achieved: false })
  })
  it('sem prazo não calcula aporte; saldo negativo conta como zero', () => {
    const g = goalProgress({ ...goal, targetDate: undefined }, -50, '2026-12-15')
    expect(g).toMatchObject({ current: 0, ratio: 0, remaining: 12_000 })
    expect(g.requiredMonthly).toBeUndefined()
  })
  it('prazo neste mês conta como 1 mês', () => {
    expect(goalProgress({ ...goal, targetDate: '2026-12-30' }, 2000, '2026-12-15')).toMatchObject({ monthsLeft: 1, requiredMonthly: 10_000 })
  })
})

describe('simulatorLink', () => {
  it('leva o plano da meta para a calculadora de juros compostos, e os meses voltam inteiros', () => {
    const p = goalProgress({ targetAmount: 12_000, targetDate: '2027-07-15', annualReturnPct: 6 }, 3000, '2026-12-15')
    expect(p.monthsLeft).toBe(7)
    const url = new URL(simulatorLink({ annualReturnPct: 6 }, p), 'http://x')
    expect(url.pathname).toBe('/calculadoras')
    expect(Object.fromEntries(url.searchParams)).toEqual({ aba: 'compound', inicial: '3000', mensal: String(p.requiredMonthly), taxa: '6', anos: '0.59' })
    expect(Math.round(Number(url.searchParams.get('anos')) * 12)).toBe(7)
  })
})

describe('goalCurrent', () => {
  const goal = { id: 'g', name: 'Reserva', targetAmount: 1000, savedAmount: 200 }
  it('usa o saldo da conta ligada, senão o valor informado à mão', () => {
    expect(goalCurrent({ ...goal, accountId: 'a1' }, new Map([['a1', 350.5]]))).toBe(350.5)
    expect(goalCurrent({ ...goal, accountId: 'apagada' }, new Map())).toBe(200)
    expect(goalCurrent(goal, new Map())).toBe(200)
    expect(goalCurrent({ id: 'g', name: 'x', targetAmount: 1 }, new Map())).toBe(0)
  })
})
