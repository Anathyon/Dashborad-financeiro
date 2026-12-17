import { z } from 'zod'
import type { ImportRule } from '@/db'
import { MAX_CATEGORY } from '@/features/transactions/schema'
import { comparable } from './categorize'

/** as regras do Firestore aceitam até 60 caracteres */
export const MAX_PATTERN = 60

/** Formulário de regra de categorização. `existing` evita duas regras com o mesmo trecho para o mesmo tipo. */
export const importRuleSchema = (existing: readonly ImportRule[]) =>
  z.object({
    pattern: z.string().trim()
      .min(2, 'Digite pelo menos 2 caracteres')
      .max(MAX_PATTERN, `Use no máximo ${MAX_PATTERN} caracteres`),
    type: z.enum(['income', 'expense']),
    category: z.string().min(1, 'Escolha uma categoria').max(MAX_CATEGORY),
  }).superRefine((v, ctx) => {
    const key = comparable(v.pattern)
    if (!key) ctx.addIssue({ code: 'custom', path: ['pattern'], message: 'Use letras ou números' })
    else if (existing.some((r) => r.type === v.type && comparable(r.pattern) === key)) {
      ctx.addIssue({ code: 'custom', path: ['pattern'], message: 'Você já tem uma regra para esse trecho' })
    }
  })

export type ImportRuleForm = z.infer<ReturnType<typeof importRuleSchema>>
