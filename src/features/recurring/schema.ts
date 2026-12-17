import { z } from 'zod'
import type { Frequency } from '@/db'
import { transactionFields } from '@/features/transactions/schema'

export const FREQUENCIES = ['weekly', 'monthly', 'yearly'] as const satisfies readonly Frequency[]

// Mesmos limites do lançamento comum (a recorrência cria lançamentos com estes campos); ver firestore.rules → validRecurring.
export const recurringSchema = z.object({
  ...transactionFields,
  frequency: z.enum(FREQUENCIES),
  startDate: z.iso.date('Informe a data da primeira ocorrência'),
  endDate: z.iso.date('Informe uma data válida').optional(),
}).superRefine((v, ctx) => {
  if (v.endDate !== undefined && v.endDate < v.startDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'O fim não pode ser antes do início' })
})

export type RecurringForm = z.infer<typeof recurringSchema>
