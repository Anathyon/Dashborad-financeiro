import type { Installment, Transaction } from '@/db'
import { addMonthsIso } from '@/lib/dates'
import { splitMoney } from '@/lib/money'

/** As regras do Firestore aceitam até 120 parcelas; o formulário, até 60 (cinco anos). */
export const MAX_INSTALLMENTS = 60

export interface InstallmentPlan {
  amount: number
  date: string
  installment: Installment
}

/**
 * Divide o total em `count` parcelas de centavos exatos, uma por mês a partir de `date`.
 * As primeiras absorvem o resto: R$ 100 em 3 vezes = 33,34 + 33,33 + 33,33 (a soma sempre fecha).
 */
export function planInstallments(total: number, date: string, count: number, group: string): InstallmentPlan[] {
  return splitMoney(total, count).map((amount, i) => ({ amount, date: addMonthsIso(date, i), installment: { group, index: i + 1, total: count } }))
}

/** "Notebook (2/6)": a descrição com o número da parcela, quando for parcelado. */
export const describeTransaction = (t: Pick<Transaction, 'description' | 'installment'>) =>
  t.installment ? `${t.description} (${t.installment.index}/${t.installment.total})` : t.description
