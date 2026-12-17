import { z } from 'zod'
import type { Category, TransactionType } from '@/db'
import { categoryTaken } from '@/features/transactions/categories'

/** o formulário aceita menos do que as regras (que permitem até 40 caracteres, o mesmo limite da categoria do lançamento) */
export const MAX_CATEGORY_NAME = 30

/** `custom`: as categorias que já existem, para recusar nome repetido (sem diferenciar maiúsculas e acentos). */
export const categorySchema = (custom: readonly Category[]) => z.object({
  name: z.string().trim()
    .min(2, 'Dê um nome com pelo menos 2 caracteres')
    .max(MAX_CATEGORY_NAME, `Use no máximo ${MAX_CATEGORY_NAME} caracteres`),
  kind: z.enum(['expense', 'income']),
}).superRefine((v, ctx) => {
  const taken = categoryTaken(v.name, v.kind, custom)
  if (taken) ctx.addIssue({ code: 'custom', path: ['name'], message: taken === 'built-in' ? 'Essa já é uma categoria padrão' : 'Você já tem uma categoria com esse nome' })
})

export type CategoryForm = { name: string; kind: TransactionType }
