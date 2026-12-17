import { useMemo } from 'react'
import type { ImportRule } from '@/db'
import { useCollection } from '@/lib/useCollection'

/** Regras de categorização da importação de extratos, em ordem alfabética do trecho. */
export function useImportRules() {
  const { items, loading, error, repo } = useCollection<ImportRule>('importRules')
  const rules = useMemo(() => [...items].sort((a, b) => a.pattern.localeCompare(b.pattern, 'pt-BR')), [items])
  return { rules, loading, error, repo }
}
