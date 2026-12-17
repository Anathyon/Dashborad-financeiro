import type { Frequency, Recurring, Transaction } from '@/db'
import { addDaysIso, addMonthsIso, addYearsIso } from '@/lib/dates'

/** Quantas ocorrências de uma recorrência são criadas de uma vez (o resto vem na execução seguinte). */
export const MAX_PER_RUN = 400
/** Trava de segurança dos laços: ninguém tem 20 mil ocorrências. */
const MAX_STEPS = 20_000

type Schedule = Pick<Recurring, 'frequency' | 'startDate' | 'endDate'>

/**
 * A k-ésima ocorrência (k = 0 é a primeira). Mensal e anual partem sempre da data inicial, então o dia não "deriva":
 * 31/01 → 28/02 → 31/03 (e não 28/03).
 */
export function nthOccurrence(s: Pick<Schedule, 'frequency' | 'startDate'>, k: number): string {
  switch (s.frequency) {
    case 'weekly': return addDaysIso(s.startDate, 7 * k)
    case 'monthly': return addMonthsIso(s.startDate, k)
    case 'yearly': return addYearsIso(s.startDate, k)
  }
}

/** Ocorrências no intervalo (`after`, `upTo`]: `after` fica de fora, `upTo` entra; nunca passa do fim da recorrência. */
export function occurrenceDates(s: Schedule, after: string | undefined, upTo: string, cap = MAX_PER_RUN): string[] {
  const limit = s.endDate !== undefined && s.endDate < upTo ? s.endDate : upTo
  const out: string[] = []
  for (let k = 0; k < MAX_STEPS; k++) {
    const date = nthOccurrence(s, k)
    if (date > limit) break
    if (after === undefined || date > after) {
      out.push(date)
      if (out.length >= cap) break
    }
  }
  return out
}

/** A primeira ocorrência em `from` ou depois dele; `undefined` quando a recorrência já terminou. */
export function nextOccurrence(s: Schedule, from: string): string | undefined {
  for (let k = 0; k < MAX_STEPS; k++) {
    const date = nthOccurrence(s, k)
    if (s.endDate !== undefined && date > s.endDate) return undefined
    if (date >= from) return date
  }
  return undefined
}

/** Id do lançamento de uma ocorrência: sempre o mesmo para a mesma recorrência e data, então gerar duas vezes não duplica. */
export const occurrenceId = (recurringId: string, date: string) => `r_${recurringId}_${date}`

/** A recorrência ainda vai gerar lançamentos? (nem pausada nem encerrada) */
export const isRunning = (r: Pick<Recurring, 'paused' | 'endDate'>, today: string) => r.paused !== true && (r.endDate === undefined || r.endDate >= today)

/** Quantas vezes por mês, em média, a recorrência acontece (semanal = 52/12). */
export const OCCURRENCES_PER_MONTH: Record<Frequency, number> = { weekly: 52 / 12, monthly: 1, yearly: 1 / 12 }

export interface GenerationPlan {
  /** lançamentos a criar, com id determinístico */
  transactions: { id: string; data: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> }[]
  /** recorrências cujo `generatedThrough` avança depois que os lançamentos forem gravados */
  advances: { id: string; generatedThrough: string }[]
}

/** O que falta criar até `today` (inclusive) para cada recorrência em andamento. */
export function planGeneration(rules: readonly Recurring[], today: string): GenerationPlan {
  const plan: GenerationPlan = { transactions: [], advances: [] }
  for (const r of rules) {
    if (r.paused) continue
    const dates = occurrenceDates(r, r.generatedThrough, today)
    const last = dates.at(-1)
    if (last === undefined) continue
    for (const date of dates) {
      plan.transactions.push({
        id: occurrenceId(r.id, date),
        data: { type: r.type, description: r.description, amount: r.amount, category: r.category, date, accountId: r.accountId, tags: r.tags, recurringId: r.id },
      })
    }
    plan.advances.push({ id: r.id, generatedThrough: last })
  }
  return plan
}
