export interface CompoundInput {
  initial: number
  monthlyContribution: number
  /** taxa anual em % (ex.: 12 = 12% a.a.) */
  annualRate: number
  years: number
}

export interface CompoundPoint {
  month: number
  invested: number
  balance: number
  interest: number
}

/** Converte taxa anual em mensal equivalente (juros compostos). */
export const annualToMonthly = (annualPct: number) =>
  Math.pow(1 + annualPct / 100, 1 / 12) - 1

export function simulateCompound({
  initial,
  monthlyContribution,
  annualRate,
  years,
}: CompoundInput): CompoundPoint[] {
  const i = annualToMonthly(annualRate)
  const months = Math.round(years * 12)
  const points: CompoundPoint[] = [
    { month: 0, invested: initial, balance: initial, interest: 0 },
  ]
  let balance = initial
  let invested = initial
  for (let m = 1; m <= months; m++) {
    balance = balance * (1 + i) + monthlyContribution
    invested += monthlyContribution
    points.push({ month: m, invested, balance, interest: balance - invested })
  }
  return points
}
