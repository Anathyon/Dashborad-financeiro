import type { Category, TransactionType } from '@/db'
import { normalizeText } from '@/lib/text'

export const EXPENSE_CATEGORIES = ['Moradia', 'Alimentação', 'Transporte', 'Saúde', 'Educação', 'Lazer', 'Assinaturas', 'Compras', 'Dívidas', 'Outros'] as const
export const INCOME_CATEGORIES = ['Salário', 'Freelance', 'Investimentos', 'Presentes', 'Outros'] as const

export const BUILT_IN_CATEGORIES: Record<TransactionType, readonly string[]> = { expense: EXPENSE_CATEGORIES, income: INCOME_CATEGORIES }

/** A categoria que fecha a lista: "Outros" fica por último, depois das personalizadas. */
const LAST = 'Outros'

/**
 * Opções do seletor de categoria de um tipo: as padrão, as personalizadas ativas (em ordem alfabética) e "Outros" no fim.
 * `current` é a categoria do lançamento em edição: se ela foi arquivada ou apagada, continua selecionável.
 */
export function categoryOptions(kind: TransactionType, custom: readonly Category[], current?: string): string[] {
  const builtIn = BUILT_IN_CATEGORIES[kind].filter((c) => c !== LAST)
  const own = custom
    .filter((c) => c.kind === kind && !c.archived)
    .map((c) => c.name)
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const options = [...builtIn, ...own, LAST]
  return current && !options.includes(current) ? [...options, current] : options
}

/** Já existe uma categoria com esse nome (sem diferenciar maiúsculas nem acentos) para esse tipo? */
export function categoryTaken(name: string, kind: TransactionType, custom: readonly Category[]): 'built-in' | 'custom' | null {
  const key = normalizeText(name)
  if (BUILT_IN_CATEGORIES[kind].some((c) => normalizeText(c) === key)) return 'built-in'
  if (custom.some((c) => c.kind === kind && normalizeText(c.name) === key)) return 'custom'
  return null
}
