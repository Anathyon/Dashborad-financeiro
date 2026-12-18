import { formatPct } from '@/lib/format'

export interface MonthSummary { income: number; expense: number; balance: number; savingsRate: number }

export const greetingAt = (hour: number) => (hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite')

/** Primeiro nome para a saudação ("Maria Teste" → "Maria"); sem nome, nada. */
export const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || undefined

/** Uma frase sobre o mês, sem julgamento: o que já dá para dizer com os lançamentos registrados. */
export function monthMessage(sum: MonthSummary, hasMonthItems: boolean): string {
  if (!hasMonthItems) return 'Nenhum lançamento neste mês ainda. Que tal registrar o primeiro?'
  if (sum.balance < 0) return 'Neste mês as despesas passaram das receitas. Vale dar uma olhada no orçamento.'
  if (sum.income > 0) return `Neste mês você guardou ${formatPct(sum.savingsRate, 0)} do que recebeu.`
  return 'Veja abaixo o resumo do mês e do mercado.'
}
