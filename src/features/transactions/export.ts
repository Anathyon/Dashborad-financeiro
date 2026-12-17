import type { Account, Transaction } from '@/db'
import { toCsv } from '@/lib/csv'
import { brDate } from '@/lib/dates'
import { describeTransaction } from './installments'

/**
 * Planilha das transações (datas em ordem crescente). Despesas saem negativas para somar direto. O valor está na
 * moeda da conta do lançamento (coluna Moeda); lançamentos sem conta são sempre em reais.
 */
export function transactionsToCsv(items: Transaction[], accountOf: (t: Transaction) => Account | undefined = () => undefined): string {
  const rows = [...items]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => {
      const account = accountOf(t)
      return [brDate(t.date), t.type === 'income' ? 'Receita' : 'Despesa', t.category, describeTransaction(t), t.type === 'income' ? t.amount : -t.amount, account?.currency ?? 'BRL', account?.name ?? '', (t.tags ?? []).join(', ')]
    })
  return toCsv([['Data', 'Tipo', 'Categoria', 'Descrição', 'Valor', 'Moeda', 'Conta', 'Tags'], ...rows])
}
