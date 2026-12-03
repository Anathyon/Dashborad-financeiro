import { annualToMonthly } from './compound-interest'

/** Patrimônio necessário para viver de renda: renda anual ÷ retorno real anual. */
export function requiredWealth(monthlyIncome: number, realAnnualRatePct: number): number | null {
  if (realAnnualRatePct <= 0 || monthlyIncome <= 0) return null
  return (monthlyIncome * 12) / (realAnnualRatePct / 100)
}

/** Meses até atingir a meta (null se passar de 100 anos ou sem progresso). */
export function monthsToTarget(p: { current: number; monthlyContribution: number; realAnnualRatePct: number; target: number }): number | null {
  const i = annualToMonthly(p.realAnnualRatePct)
  let balance = p.current
  for (let m = 0; m <= 1200; m++) {
    if (balance >= p.target) return m
    balance = balance * (1 + i) + p.monthlyContribution
  }
  return null
}
