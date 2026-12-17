import type { Category } from '@/db'
import { categorySchema, MAX_CATEGORY_NAME } from './schema'

const custom: Category[] = [{ id: '1', name: 'Pets', kind: 'expense' }]
const messages = (over: Record<string, unknown>) => {
  const r = categorySchema(custom).safeParse({ name: 'Viagens', kind: 'expense', ...over })
  return r.success ? [] : r.error.issues.map((i) => i.message)
}

describe('categorySchema', () => {
  it('aceita um nome novo e apara os espaços', () => {
    const r = categorySchema(custom).safeParse({ name: '  Viagens  ', kind: 'expense' })
    expect(r.success && r.data.name).toBe('Viagens')
  })
  it('exige 2 a 30 caracteres', () => {
    expect(messages({ name: 'a' })).toEqual(['Dê um nome com pelo menos 2 caracteres'])
    expect(messages({ name: '   ' })).toHaveLength(1)
    expect(messages({ name: 'x'.repeat(MAX_CATEGORY_NAME) })).toEqual([])
    expect(messages({ name: 'x'.repeat(MAX_CATEGORY_NAME + 1) })).toEqual([`Use no máximo ${MAX_CATEGORY_NAME} caracteres`])
  })
  it('recusa nome de categoria padrão ou já criada (sem diferenciar maiúsculas e acentos)', () => {
    expect(messages({ name: 'alimentacao' })).toEqual(['Essa já é uma categoria padrão'])
    expect(messages({ name: 'pets' })).toEqual(['Você já tem uma categoria com esse nome'])
    expect(messages({ name: 'Pets', kind: 'income' })).toEqual([])
  })
  it('tipo fora de receita/despesa é recusado', () => {
    expect(messages({ kind: 'transfer' })).toHaveLength(1)
  })
})
