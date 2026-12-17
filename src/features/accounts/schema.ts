import { z } from 'zod'
import { CURRENCIES, hasAtMostCents, type Currency } from '@/lib/money'

// Os formulários nunca aceitam mais do que `validAccount` / `validTransfer` (firestore.rules) permitem; podem
// aceitar menos. rules-tests/ confere esse sentido de compatibilidade.
export const ACCOUNT_KINDS = ['checking', 'savings', 'cash', 'credit-card', 'other'] as const
export const MAX_ACCOUNT_NAME = 40
export const MAX_DESCRIPTION = 120
/** as regras exigem |valor| < 1e12 */
export const MAX_BALANCE = 999_999_999_999.99

const money = (positive: boolean) => {
  const base = z.number({ error: 'Informe o valor' })
    .max(MAX_BALANCE, 'Valor alto demais')
    .refine(hasAtMostCents, 'Use no máximo 2 casas decimais')
  return positive ? base.positive('O valor deve ser maior que zero') : base.min(-MAX_BALANCE, 'Valor alto demais')
}

const day = z.number({ error: 'Informe o dia' }).int('Use um número inteiro').min(1, 'Dia de 1 a 31').max(31, 'Dia de 1 a 31')

export const accountSchema = z.object({
  name: z.string().trim().min(2, 'Dê um nome à conta (mínimo 2 caracteres)').max(MAX_ACCOUNT_NAME, `Use no máximo ${MAX_ACCOUNT_NAME} caracteres`),
  kind: z.enum(ACCOUNT_KINDS),
  currency: z.enum(CURRENCIES),
  /** saldo na abertura no app; pode ser negativo (cheque especial, dívida de cartão já existente) */
  initialBalance: money(false),
  closingDay: day.optional(),
  dueDay: day.optional(),
  creditLimit: money(false).min(0, 'O limite não pode ser negativo').optional(),
}).superRefine((v, ctx) => {
  if (v.kind !== 'credit-card') return
  if (v.closingDay === undefined) ctx.addIssue({ code: 'custom', path: ['closingDay'], message: 'Informe o dia de fechamento da fatura' })
  if (v.dueDay === undefined) ctx.addIssue({ code: 'custom', path: ['dueDay'], message: 'Informe o dia de vencimento' })
})

export type AccountForm = z.infer<typeof accountSchema>

/**
 * Transferência entre duas contas. Quando as moedas são diferentes é preciso dizer quanto chegou no destino
 * (a conversão real depende do câmbio e das tarifas do banco, então não é calculada pelo app).
 */
export const transferSchema = (currencyOf: (accountId: string) => Currency | undefined) => z.object({
  fromAccountId: z.string().min(1, 'Escolha a conta de origem'),
  toAccountId: z.string().min(1, 'Escolha a conta de destino'),
  amount: money(true),
  toAmount: money(true).optional(),
  date: z.iso.date('Informe uma data válida'),
  description: z.string().trim().max(MAX_DESCRIPTION, `Use no máximo ${MAX_DESCRIPTION} caracteres`).optional(),
}).superRefine((v, ctx) => {
  if (v.fromAccountId && v.fromAccountId === v.toAccountId) ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Escolha contas diferentes' })
  const from = currencyOf(v.fromAccountId)
  const to = currencyOf(v.toAccountId)
  if (from && to && from !== to && v.toAmount === undefined) {
    ctx.addIssue({ code: 'custom', path: ['toAmount'], message: `Informe quanto chegou em ${to}` })
  }
})

export type TransferForm = z.infer<ReturnType<typeof transferSchema>>
