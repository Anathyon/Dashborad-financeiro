import { describe, expect, it } from 'vitest'
import type { ImportRule } from '@/db'
import { buildHistory, descriptionKey, keywordCategory, looksLikeCardPayment, ruleCategory, suggestCategory } from './categorize'

const rule = (pattern: string, category: string, type: ImportRule['type'] = 'expense'): ImportRule => ({ id: pattern, pattern, category, type })

describe('descriptionKey', () => {
  it('tira números, acentos e as palavras de praxe do banco', () => {
    expect(descriptionKey('COMPRA CARTAO DEB MC 12/12 PADARIA SAO JOSE')).toBe('padaria sao jose')
    expect(descriptionKey('Padaria São José 0412')).toBe('padaria sao jose')
    expect(descriptionKey('PIX ENVIADO - JOAO DA SILVA')).toBe('joao silva')
  })

  it('sem nada além das palavras de praxe, usa o que tiver', () => {
    expect(descriptionKey('PIX ENVIADO')).toBe('pix enviado')
    expect(descriptionKey('123 456')).toBe('')
  })
})

describe('keywordCategory', () => {
  it.each([
    ['IFOOD *RESTAURANTE', 'Alimentação'],
    ['UBER *TRIP HELP.UBER.COM', 'Transporte'],
    ['DROGASIL 1234', 'Saúde'],
    ['NETFLIX.COM', 'Assinaturas'],
    ['AMAZON PRIME CANAIS', 'Assinaturas'],
    ['AMAZON MARKETPLACE', 'Compras'],
    ['PAGTO ELETRON COBRANCA ENEL', 'Moradia'],
    ['Supermercado Pão de Açúcar', 'Alimentação'],
    ['MERCADOLIVRE*VENDEDOR', 'Compras'],
  ])('%s → %s', (description, category) => {
    expect(keywordCategory(description, 'expense')).toBe(category)
  })

  it('procura a palavra inteira', () => {
    expect(keywordCategory('BARBEARIA DO ZE', 'expense')).toBeUndefined()
    expect(keywordCategory('METROPOLE MODAS', 'expense')).toBeUndefined()
  })

  it('não sugere nada para frases ambíguas (Mercado Pago é meio de pagamento)', () => {
    expect(keywordCategory('MERCADO PAGO *LOJA X', 'expense')).toBeUndefined()
    expect(keywordCategory('MERCADO DO BAIRRO', 'expense')).toBe('Alimentação')
  })

  it('usa o dicionário do tipo do lançamento', () => {
    expect(keywordCategory('SALARIO EMPRESA XYZ', 'income')).toBe('Salário')
    expect(keywordCategory('RENDIMENTO POUPANCA', 'income')).toBe('Investimentos')
    expect(keywordCategory('UBER DO BRASIL', 'income')).toBeUndefined()
  })
})

describe('ruleCategory', () => {
  it('a regra de trecho mais longo ganha, e só vale para o tipo dela', () => {
    const rules = [rule('uber', 'Transporte'), rule('uber eats', 'Alimentação'), rule('uber', 'Freelance', 'income')]
    expect(ruleCategory('UBER *EATS PEDIDO', 'expense', rules)).toBe('Alimentação')
    expect(ruleCategory('UBER *TRIP', 'expense', rules)).toBe('Transporte')
    expect(ruleCategory('UBER DO BRASIL REPASSE', 'income', rules)).toBe('Freelance')
    expect(ruleCategory('99 POP', 'expense', rules)).toBeUndefined()
  })

  it('ignora maiúsculas, acentos e pontuação dos dois lados', () => {
    expect(ruleCategory('PAG*JOSÉ  DA SILVA', 'expense', [rule('José da Silva', 'Moradia')])).toBe('Moradia')
  })
})

describe('buildHistory', () => {
  it('a categoria mais usada para o estabelecimento; empate fica com a mais recente; "Outros" não conta', () => {
    const history = buildHistory([
      { type: 'expense', description: 'Padaria São José 0412', category: 'Alimentação', date: '2026-10-01' },
      { type: 'expense', description: 'PADARIA SAO JOSE', category: 'Alimentação', date: '2026-11-01' },
      { type: 'expense', description: 'COMPRA PADARIA SAO JOSE', category: 'Lazer', date: '2026-12-01' },
      { type: 'expense', description: 'Posto Shell', category: 'Transporte', date: '2026-10-01' },
      { type: 'expense', description: 'Posto Shell', category: 'Lazer', date: '2026-11-01' },
      { type: 'expense', description: 'Loja aleatória', category: 'Outros', date: '2026-11-01' },
      { type: 'income', description: 'PADARIA SAO JOSE', category: 'Freelance', date: '2026-11-01' },
    ])
    expect(history.get('expense|padaria sao jose')).toBe('Alimentação')
    expect(history.get('expense|posto shell')).toBe('Lazer')
    expect(history.get('income|padaria sao jose')).toBe('Freelance')
    expect(history.has('expense|loja aleatoria')).toBe(false)
  })
})

describe('suggestCategory', () => {
  const ctx = {
    rules: [rule('padaria', 'Lazer')],
    history: new Map([['expense|posto shell', 'Viagens']]),
    valid: (c: string) => ['Alimentação', 'Transporte', 'Outros'].includes(c),
  }

  it('ordem: arquivo > regra > histórico > dicionário > Outros', () => {
    expect(suggestCategory({ description: 'Padaria', category: 'Alimentação' }, 'expense', ctx)).toEqual({ category: 'Alimentação', source: 'file' })
    expect(suggestCategory({ description: 'Padaria', category: 'Categoria apagada' }, 'expense', ctx)).toEqual({ category: 'Lazer', source: 'rule' })
    expect(suggestCategory({ description: 'POSTO SHELL 123' }, 'expense', ctx)).toEqual({ category: 'Viagens', source: 'history' })
    expect(suggestCategory({ description: 'Posto Ipiranga' }, 'expense', ctx)).toEqual({ category: 'Transporte', source: 'keyword' })
    expect(suggestCategory({ description: 'XPTO 123' }, 'expense', ctx)).toEqual({ category: 'Outros', source: 'default' })
  })
})

describe('looksLikeCardPayment', () => {
  it.each(['Pagamento recebido', 'PAGTO FATURA CARTAO', 'Pagamento de fatura', 'PAG FAT NUBANK', 'Pgto cartão de crédito', 'FATURA DO CARTAO'])('%s', (d) => {
    expect(looksLikeCardPayment(d)).toBe(true)
  })

  it.each(['Pagamento de boleto', 'PAGTO ELETRON COBRANCA ENEL', 'Pix enviado', 'CARTAO DE TODOS'])('%s não', (d) => {
    expect(looksLikeCardPayment(d)).toBe(false)
  })
})
