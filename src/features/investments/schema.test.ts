import { dividendSchema, investmentSchema, manualPriceSchema, tickerProblem, toInvestmentData } from './schema'

const valid = { kind: 'buy', ticker: 'PETR4', assetClass: 'stock', quantity: 10, averagePrice: 38.4567, purchaseDate: '2026-12-01' }
const issues = (over: Record<string, unknown>) => {
  const r = investmentSchema.safeParse({ ...valid, ...over })
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]))
}

describe('investmentSchema', () => {
  it('aceita preço médio com mais de 2 casas (o campo antigo bloqueava com step=0.01)', () => {
    expect(issues({})).toEqual({})
    expect(issues({ averagePrice: 0.00012345 })).toEqual({})
  })

  // Regressão: quantidade/preço/data vazios eram rejeitados em silêncio (a tela só mostrava erro do ativo).
  it('campos vazios geram mensagem por campo', () => {
    expect(issues({ quantity: NaN })).toEqual({ quantity: 'Informe a quantidade' })
    expect(issues({ averagePrice: NaN })).toEqual({ averagePrice: 'Informe o preço' })
    expect(issues({ purchaseDate: '' })).toEqual({ purchaseDate: 'Informe uma data válida' })
    expect(issues({ ticker: '' })).toMatchObject({ ticker: 'Informe o ativo' })
  })
  it('quantidade e preço positivos e dentro do teto das regras', () => {
    expect(issues({ quantity: 0 })).toEqual({ quantity: 'A quantidade deve ser maior que zero' })
    expect(issues({ averagePrice: -1 })).toEqual({ averagePrice: 'O preço deve ser maior que zero' })
    expect(issues({ quantity: 1e12 })).toEqual({ quantity: 'Valor alto demais' })
  })

  it('ações e FIIs exigem código no formato da B3', () => {
    expect(issues({ ticker: 'PETR' })).toEqual({})           // 4 caracteres é o mínimo
    expect(issues({ ticker: 'PET' }).ticker).toMatch(/B3/)
    expect(issues({ ticker: 'PETR 4' }).ticker).toMatch(/B3/)
    expect(issues({ ticker: 'PETR4.SA' }).ticker).toMatch(/B3/)
    expect(issues({ ticker: 'hglg11', assetClass: 'fii' })).toEqual({}) // minúsculas são normalizadas depois
  })
  it('cripto aceita símbolos curtos; renda fixa e outros aceitam nome livre', () => {
    expect(issues({ ticker: 'BTC', assetClass: 'crypto' })).toEqual({})
    expect(issues({ ticker: 'BTC-BRL', assetClass: 'crypto' }).ticker).toMatch(/símbolo/)
    expect(issues({ ticker: 'CDB Inter', assetClass: 'fixed-income' })).toEqual({})
    expect(issues({ ticker: 'Casa própria', assetClass: 'other' })).toEqual({})
  })
  it('renda fixa aceita nome descritivo até 40 caracteres (limite das regras do Firestore)', () => {
    expect(issues({ ticker: 'Tesouro Selic 2029', assetClass: 'fixed-income' })).toEqual({})
    expect(issues({ ticker: 'x'.repeat(41), assetClass: 'fixed-income' })).toEqual({ ticker: 'Use no máximo 40 caracteres' })
  })
  it('exterior exige o código da bolsa e a cotação do dólar na data', () => {
    expect(issues({ ticker: 'BRK.B', assetClass: 'foreign', fxRate: 5.4 })).toEqual({})
    expect(issues({ ticker: 'VOO', assetClass: 'foreign' })).toEqual({ fxRate: 'Informe a cotação do dólar na data' })
    expect(issues({ ticker: 'VOO 2', assetClass: 'foreign', fxRate: 5 }).ticker).toMatch(/bolsa americana/)
    expect(issues({ ticker: 'VOO', assetClass: 'foreign', fxRate: 1000 })).toEqual({ fxRate: 'Cotação alta demais' })
  })
  it('renda fixa com indexador: taxa na faixa do indexador e vencimento depois da aplicação', () => {
    const cdb = { ticker: 'CDB Banco X', assetClass: 'fixed-income', indexer: 'cdi' }
    expect(issues({ ...cdb, rate: 110, maturityDate: '2028-01-01' })).toEqual({})
    expect(issues({ ...cdb })).toEqual({ rate: 'Informe a taxa' })
    expect(issues({ ...cdb, rate: 500 })).toEqual({ rate: 'Use de 1 a 300 (% do CDI)' })
    expect(issues({ ...cdb, indexer: 'ipca', rate: -2 })).toEqual({})
    expect(issues({ ...cdb, rate: 100, maturityDate: '2026-11-01' })).toEqual({ maturityDate: 'O vencimento deve ser depois da aplicação' })
    expect(issues({ ticker: 'CDB sem indexador', assetClass: 'fixed-income' })).toEqual({}) // vale pelo custo ou pelo preço informado
  })
  it('taxas não podem ser negativas', () => {
    expect(issues({ fees: -1 })).toEqual({ fees: 'Não pode ser negativo' })
    expect(issues({ fees: 0 })).toEqual({})
  })

  // O zod pula refinamentos quando há erro de tipo; o `when` garante o erro do código mesmo assim.
  it('mostra erro do código e de outro campo ao mesmo tempo', () => {
    expect(issues({ ticker: 'PET', quantity: NaN })).toEqual({ ticker: expect.stringMatching(/B3/), quantity: 'Informe a quantidade' })
  })
})

describe('tickerProblem', () => {
  it('é a mesma regra usada pelo schema', () => {
    expect(tickerProblem('stock', 'PETR4')).toBeUndefined()
    expect(tickerProblem('stock', '  petr4 ')).toBeUndefined()
    expect(tickerProblem('fii', 'X')).toBeDefined()
    expect(tickerProblem('other', 'qualquer coisa')).toBeUndefined()
  })
})

describe('toInvestmentData', () => {
  const base = { ...valid, kind: 'buy' as const, assetClass: 'stock' as const }
  it('guarda só os campos da classe e do tipo de operação', () => {
    expect(toInvestmentData({ ...base, ticker: ' petr4 ', fees: 0, fxRate: 5, indexer: 'cdi', rate: 100, taxExempt: true })).toEqual({
      kind: 'buy', ticker: 'PETR4', assetClass: 'stock', quantity: 10, averagePrice: 38.4567, purchaseDate: '2026-12-01',
      fees: undefined, fxRate: undefined, indexer: undefined, rate: undefined, maturityDate: undefined, taxExempt: undefined,
    })
    expect(toInvestmentData({ ...base, ticker: 'CDB', assetClass: 'fixed-income', indexer: 'cdi', rate: 110, maturityDate: '2028-01-01', taxExempt: false }))
      .toMatchObject({ indexer: 'cdi', rate: 110, maturityDate: '2028-01-01', taxExempt: undefined })
    // na venda de renda fixa as condições da aplicação não se repetem
    expect(toInvestmentData({ ...base, kind: 'sell', ticker: 'CDB', assetClass: 'fixed-income', indexer: 'cdi', rate: 110 })).toMatchObject({ indexer: undefined, rate: undefined })
    expect(toInvestmentData({ ...base, ticker: 'VOO', assetClass: 'foreign', fxRate: 5.5, fees: 1 })).toMatchObject({ fxRate: 5.5, fees: 1 })
  })
})

describe('dividendSchema e manualPriceSchema', () => {
  const ok = { ticker: 'ITUB4', kind: 'jcp', amount: 85, date: '2026-12-01', withheld: 15 }
  it('provento válido e erros por campo', () => {
    expect(dividendSchema.safeParse(ok).success).toBe(true)
    const r = dividendSchema.safeParse({ ...ok, amount: 0.001, withheld: -1, date: '' })
    expect(r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]))).toEqual({
      amount: 'Use no máximo 2 casas decimais', withheld: 'Não pode ser negativo', date: 'Informe uma data válida',
    })
  })
  it('preço manual positivo', () => {
    expect(manualPriceSchema.safeParse({ price: 101.2345 }).success).toBe(true)
    expect(manualPriceSchema.safeParse({ price: 0 }).success).toBe(false)
  })
})
