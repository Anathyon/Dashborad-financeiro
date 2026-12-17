import { z } from 'zod'
import { MAX_AMOUNT, MAX_ACCOUNT_ID, MAX_CATEGORY } from '@/features/transactions/schema'
import { hasAtMostCents } from '@/lib/money'

// Mesmos limites de validBudget / validGoal em firestore.rules (o formulário pode ser mais rígido, nunca mais frouxo).
export const MAX_GOAL_NAME = 60

const money = (required: string, tooSmall: string) => z.number({ error: required }).positive(tooSmall).max(MAX_AMOUNT, 'Valor alto demais').refine(hasAtMostCents, 'Use no máximo 2 casas decimais')

export const budgetSchema = z.object({
  category: z.string().min(1, 'Escolha uma categoria').max(MAX_CATEGORY),
  limit: money('Informe o limite', 'O limite deve ser maior que zero'),
})
export type BudgetForm = z.infer<typeof budgetSchema>

export const goalSchema = z.object({
  name: z.string().trim().min(2, 'Dê um nome à meta (mínimo 2 caracteres)').max(MAX_GOAL_NAME, `Use no máximo ${MAX_GOAL_NAME} caracteres`),
  targetAmount: money('Informe o valor da meta', 'A meta deve ser maior que zero'),
  targetDate: z.iso.date('Informe uma data válida').optional(),
  savedAmount: z.number({ error: 'Informe um valor' }).min(0, 'Não pode ser negativo').max(MAX_AMOUNT, 'Valor alto demais').refine(hasAtMostCents, 'Use no máximo 2 casas decimais').optional(),
  accountId: z.string().min(1).max(MAX_ACCOUNT_ID).optional(),
  annualReturnPct: z.number({ error: 'Informe um número' }).min(0, 'Use 0 ou mais').max(100, 'Use no máximo 100%').optional(),
})
export type GoalForm = z.infer<typeof goalSchema>
