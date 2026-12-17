import { MAX_DESCRIPTION, transactionSchema } from './schema'
import { MAX_TAG, MAX_TAGS } from './tags'

const valid = { type: 'expense', description: 'Mercado', amount: 150.5, category: 'Alimentação', date: '2026-12-03' }
const messages = (over: Record<string, unknown>) => {
  const r = transactionSchema.safeParse({ ...valid, ...over })
  return r.success ? [] : r.error.issues.map((i) => i.message)
}

describe('transactionSchema', () => {
  it('aceita uma transação válida e remove espaços das pontas da descrição', () => {
    const r = transactionSchema.safeParse({ ...valid, description: '  Mercado  ' })
    expect(r.success && r.data.description).toBe('Mercado')
  })

  // Regressão: sem limite no formulário, o servidor rejeitava (regras: 120) e o aviso mentia sobre o formulário.
  it('rejeita descrição acima do limite das regras do Firestore', () => {
    expect(messages({ description: 'x'.repeat(MAX_DESCRIPTION) })).toEqual([])
    expect(messages({ description: 'x'.repeat(MAX_DESCRIPTION + 1) })).toEqual([`Use no máximo ${MAX_DESCRIPTION} caracteres`])
  })
  it('rejeita descrição curta ou só com espaços', () => {
    expect(messages({ description: 'a' })).toHaveLength(1)
    expect(messages({ description: '     ' })).toHaveLength(1)
  })

  it('valor: obrigatório (NaN de campo vazio), positivo e dentro do teto das regras', () => {
    expect(messages({ amount: NaN })).toEqual(['Informe o valor'])
    expect(messages({ amount: 0 })).toEqual(['O valor deve ser maior que zero'])
    expect(messages({ amount: -5 })).toEqual(['O valor deve ser maior que zero'])
    expect(messages({ amount: 1e12 })).toEqual(['Valor alto demais'])
    expect(messages({ amount: 999_999_999_999.99 })).toEqual([])
  })
  it('valor: no máximo centavos, sem recusar somas de ponto flutuante', () => {
    expect(messages({ amount: 10.005 })).toEqual(['Use no máximo 2 casas decimais'])
    expect(messages({ amount: 0.1 + 0.2 })).toEqual([])
    // valores grandes: o produto n × 100 já carrega erro de ponto flutuante maior que 1e-6
    for (const amount of [1234567890.12, 987654321.99, 999_999_999_999.99]) expect(messages({ amount }), String(amount)).toEqual([])
    expect(messages({ amount: 1234567890.123 })).toEqual(['Use no máximo 2 casas decimais'])
    expect(messages({ amount: 1500.5 })).toEqual([])
    expect(messages({ amount: 0.01 })).toEqual([])
  })

  // Regressão: a data vazia era rejeitada em silêncio (o erro existia, mas a tela não o mostrava).
  it('data: vazia, malformada e inexistente no calendário são rejeitadas com mensagem', () => {
    for (const date of ['', '03/12/2026', '2026-13-01', '2026-02-30']) {
      expect(messages({ date })).toEqual(['Informe uma data válida'])
    }
    expect(messages({ date: '2028-02-29' })).toEqual([]) // ano bissexto
  })

  it('tipo fora de receita/despesa é rejeitado', () => {
    expect(messages({ type: 'transfer' })).toHaveLength(1)
  })

  it('tags: opcionais, até 10 e de 1 a 24 caracteres (os limites das regras do Firestore)', () => {
    expect(messages({})).toEqual([])
    expect(messages({ tags: [] })).toEqual([])
    expect(messages({ tags: Array.from({ length: MAX_TAGS }, (_, i) => `t${i}`) })).toEqual([])
    expect(messages({ tags: Array.from({ length: MAX_TAGS + 1 }, (_, i) => `t${i}`) })).toHaveLength(1)
    expect(messages({ tags: ['x'.repeat(MAX_TAG)] })).toEqual([])
    expect(messages({ tags: ['x'.repeat(MAX_TAG + 1)] })).toHaveLength(1)
    expect(messages({ tags: [''] })).toHaveLength(1)
    expect(messages({ tags: 'viagem' })).toHaveLength(1)
  })
})
