import { z } from 'zod'
import { hasAtMostCents, toCents } from '@/lib/money'
import { MAX_INSTALLMENTS } from './installments'
import { MAX_TAG, MAX_TAGS } from './tags'

// O formulário nunca pode aceitar mais do que `validTransaction` (firestore.rules) permite; pode aceitar
// menos (ex.: descrição de 2+ caracteres, as regras aceitam 1). Se o servidor recusar o que a tela aceita,
// o lançamento aparece e some (a escrita é otimista). rules-tests/ confere esse sentido de compatibilidade.
export const MAX_DESCRIPTION = 120
export const MAX_CATEGORY = 40
/** as regras aceitam ids de até 60 caracteres */
export const MAX_ACCOUNT_ID = 60
/** a regra exige valor < 1e12 */
export const MAX_AMOUNT = 999_999_999_999.99

/** Campos que lançamentos e recorrências têm em comum (as recorrências usam `startDate` no lugar de `date`). */
export const transactionFields = {
  type: z.enum(['income', 'expense']),
  description: z.string().trim()
    .min(2, 'Descreva a transação (mínimo 2 caracteres)')
    .max(MAX_DESCRIPTION, `Use no máximo ${MAX_DESCRIPTION} caracteres`),
  amount: z.number({ error: 'Informe o valor' })
    .positive('O valor deve ser maior que zero')
    .max(MAX_AMOUNT, 'Valor alto demais')
    .refine(hasAtMostCents, 'Use no máximo 2 casas decimais'),
  category: z.string().min(1, 'Escolha uma categoria').max(MAX_CATEGORY),
  /** conta do lançamento; sem ela o lançamento só entra nos totais do período */
  accountId: z.string().min(1).max(MAX_ACCOUNT_ID).optional(),
  /** etiquetas livres; as regras aceitam até 10, de 1 a 24 caracteres cada */
  tags: z.array(z.string().min(1).max(MAX_TAG)).max(MAX_TAGS).optional(),
}

export const transactionSchema = z.object({
  ...transactionFields,
  date: z.iso.date('Informe uma data válida'),
  /** só existe no formulário (não é gravado): em quantas parcelas mensais dividir o valor; vazio = à vista */
  installments: z.number({ error: 'Informe um número' })
    .int('Use um número inteiro')
    .min(1, 'Use pelo menos 1 parcela')
    .max(MAX_INSTALLMENTS, `Use no máximo ${MAX_INSTALLMENTS} parcelas`)
    .optional(),
}).superRefine((v, ctx) => {
  // cada parcela precisa valer ao menos 1 centavo (as regras recusam valor zero)
  if (v.installments !== undefined && Number.isFinite(v.amount) && toCents(v.amount) < v.installments) {
    ctx.addIssue({ code: 'custom', path: ['installments'], message: 'O valor é pequeno demais para tantas parcelas' })
  }
})

export type TransactionForm = z.infer<typeof transactionSchema>
