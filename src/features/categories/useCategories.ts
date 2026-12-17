import { useMemo } from 'react'
import type { Category } from '@/db'
import { useCollection } from '@/lib/useCollection'

/** Categorias personalizadas do workspace (as padrão estão em features/transactions/categories.ts). */
export function useCategories() {
  const { items, loading, error, repo } = useCollection<Category>('categories')
  const custom = useMemo(() => [...items].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [items])
  return { custom, loading, error, repo }
}
