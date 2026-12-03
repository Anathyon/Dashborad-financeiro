/** Alíquota regressiva de IR sobre renda fixa tributável, por prazo em dias. */
export const irRateByDays = (days: number) => (days <= 180 ? 22.5 : days <= 360 ? 20 : days <= 720 ? 17.5 : 15)

export interface FixedIncomeResult {
  gross: number
  profit: number
  irRate: number
  ir: number
  net: number
  netReturnPct: number
  netAnnualPct: number
}

export function projectFixedIncome(p: { amount: number; days: number; cdiAnnualPct: number; percentOfCdi: number; taxable: boolean }): FixedIncomeResult {
  const annual = (p.cdiAnnualPct * p.percentOfCdi) / 100 / 100
  const gross = p.amount * Math.pow(1 + annual, p.days / 365)
  const profit = gross - p.amount
  const irRate = p.taxable ? irRateByDays(p.days) : 0
  const ir = (profit * irRate) / 100
  const net = gross - ir
  const netReturnPct = (net / p.amount - 1) * 100
  const netAnnualPct = (Math.pow(net / p.amount, 365 / p.days) - 1) * 100
  return { gross, profit, irRate, ir, net, netReturnPct, netAnnualPct }
}

/** % do CDI que um CDB precisa pagar para empatar com uma LCI/LCA isenta. */
export const equivalentCdbPercent = (exemptPercentOfCdi: number, days: number) =>
  exemptPercentOfCdi / (1 - irRateByDays(days) / 100)
