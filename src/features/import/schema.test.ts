import { describe, expect, it } from 'vitest'
import { importRuleSchema, MAX_PATTERN } from './schema'

const messages = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues.map((i) => i.message) ?? []

describe('importRuleSchema', () => {
  const existing = [{ id: 'r1', pattern: 'Uber', category: 'Transporte', type: 'expense' as const }]

  it('aceita trecho, tipo e categoria (e tira espaços das pontas)', () => {
    const r = importRuleSchema(existing).safeParse({ pattern: '  ifood ', type: 'expense', category: 'Alimentação' })
    expect(r.success && r.data.pattern).toBe('ifood')
  })

  it('recusa trecho curto, longo, sem letras nem números', () => {
    expect(messages(importRuleSchema([]).safeParse({ pattern: 'a', type: 'expense', category: 'Lazer' }))).toEqual(['Digite pelo menos 2 caracteres'])
    expect(messages(importRuleSchema([]).safeParse({ pattern: 'x'.repeat(MAX_PATTERN + 1), type: 'expense', category: 'Lazer' }))).toEqual([`Use no máximo ${MAX_PATTERN} caracteres`])
    expect(messages(importRuleSchema([]).safeParse({ pattern: '**', type: 'expense', category: 'Lazer' }))).toEqual(['Use letras ou números'])
  })

  it('recusa trecho repetido no mesmo tipo (sem diferenciar maiúsculas e acentos), mas aceita no outro tipo', () => {
    expect(messages(importRuleSchema(existing).safeParse({ pattern: 'UBER', type: 'expense', category: 'Lazer' }))).toEqual(['Você já tem uma regra para esse trecho'])
    expect(importRuleSchema(existing).safeParse({ pattern: 'uber', type: 'income', category: 'Freelance' }).success).toBe(true)
  })

  it('exige categoria', () => {
    expect(messages(importRuleSchema([]).safeParse({ pattern: 'uber', type: 'expense', category: '' }))).toEqual(['Escolha uma categoria'])
  })
})
