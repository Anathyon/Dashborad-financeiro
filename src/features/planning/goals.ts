import { differenceInCalendarMonths, parseISO } from 'date-fns'
import type { Goal } from '@/db'
import { fromCents, toCents } from '@/lib/money'
import { annualToMonthly } from '@/features/calculators/lib/compound-interest'

/**
 * Aporte mensal para sair de `current` e chegar a `target` em `months` meses, com rendimento de `annualRatePct` ao ano.
 * Mesma convenção do simulador de juros compostos: o rendimento do mês entra antes do aporte (aporte no fim do mês).
 * Arredonda para cima, ao centavo: pagar o valor devolvido garante chegar à meta. Zero quando o rendimento sozinho já basta.
 */
export function requiredMonthlyContribution(p: { current: number; target: number; months: number; annualRatePct: number }): number {
  if (!(p.months >= 1)) return Math.max(0, fromCents(Math.ceil(toCents(p.target - p.current))))
  const i = annualToMonthly(p.annualRatePct)
  const growth = Math.pow(1 + i, p.months)
  const missing = p.target - p.current * growth
  if (missing <= 0) return 0
  const pmt = i === 0 ? missing / p.months : (missing * i) / (growth - 1)
  // toPrecision(12) tira o ruído de ponto flutuante antes de arredondar para cima (33,3333…34 não vira 33,35)
  return fromCents(Math.ceil(Number((pmt * 100).toPrecision(12))))
}

export interface GoalProgress {
  /** quanto já se tem, em reais */
  current: number
  /** 0 a 1 (limitado em 1) */
  ratio: number
  remaining: number
  achieved: boolean
  /** meses até o prazo (mínimo 1); ausente sem prazo */
  monthsLeft?: number
  /** prazo já passou e a meta não foi atingida */
  overdue: boolean
  /** aporte mensal para chegar no prazo; ausente sem prazo, atingida ou atrasada */
  requiredMonthly?: number
}

export function goalProgress(goal: Pick<Goal, 'targetAmount' | 'targetDate' | 'annualReturnPct'>, current: number, today: string): GoalProgress {
  const safeCurrent = Number.isFinite(current) ? Math.max(0, current) : 0
  const remaining = Math.max(0, fromCents(toCents(goal.targetAmount) - toCents(safeCurrent)))
  const achieved = remaining === 0
  const ratio = Math.min(1, toCents(safeCurrent) / Math.max(1, toCents(goal.targetAmount)))
  const base = { current: safeCurrent, ratio, remaining, achieved }
  if (!goal.targetDate || achieved) return { ...base, overdue: false }
  if (goal.targetDate < today) return { ...base, overdue: true }
  const monthsLeft = Math.max(1, differenceInCalendarMonths(parseISO(goal.targetDate), parseISO(today)))
  return {
    ...base, overdue: false, monthsLeft,
    requiredMonthly: requiredMonthlyContribution({ current: safeCurrent, target: goal.targetAmount, months: monthsLeft, annualRatePct: goal.annualReturnPct ?? 0 }),
  }
}

/** Endereço da calculadora de juros compostos já preenchida com o plano da meta. */
export function simulatorLink(goal: Pick<Goal, 'annualReturnPct'>, p: GoalProgress): string {
  // em anos com 2 casas, arredondado para cima: o simulador volta a 12 × anos meses inteiros (7 meses = 0,59 ano)
  const years = Math.ceil(((p.monthsLeft ?? 12) / 12) * 100) / 100
  const q = new URLSearchParams({ aba: 'compound', inicial: String(p.current), mensal: String(p.requiredMonthly ?? 0), taxa: String(goal.annualReturnPct ?? 0), anos: String(years) })
  return `/calculadoras?${q.toString()}`
}

/** Quanto a meta já tem: o saldo da conta ligada (em reais) ou o valor informado à mão. */
export const goalCurrent = (goal: Goal, accountBrl: ReadonlyMap<string, number>) =>
  goal.accountId !== undefined && accountBrl.has(goal.accountId) ? (accountBrl.get(goal.accountId) ?? 0) : (goal.savedAmount ?? 0)

