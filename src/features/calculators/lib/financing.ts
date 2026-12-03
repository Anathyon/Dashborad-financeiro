import { annualToMonthly } from './compound-interest'

export type AmortizationSystem = 'price' | 'sac'

export interface Installment {
  n: number
  payment: number
  interest: number
  amortization: number
  balance: number
}

export interface FinancingResult {
  installments: Installment[]
  totalPaid: number
  totalInterest: number
}

export function simulateFinancing(p: { principal: number; annualRate: number; months: number; system: AmortizationSystem }): FinancingResult {
  const { principal, months, system } = p
  const i = annualToMonthly(p.annualRate)
  const fixed = i === 0 ? principal / months : (principal * i) / (1 - Math.pow(1 + i, -months))
  const installments: Installment[] = []
  let balance = principal
  for (let n = 1; n <= months; n++) {
    const interest = balance * i
    const amortization = system === 'sac' ? principal / months : fixed - interest
    const payment = interest + amortization
    balance = Math.max(0, balance - amortization)
    installments.push({ n, payment, interest, amortization, balance })
  }
  const totalPaid = installments.reduce((s, x) => s + x.payment, 0)
  return { installments, totalPaid, totalInterest: totalPaid - principal }
}
