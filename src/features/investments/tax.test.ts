import type { Dividend, Investment } from '@/db'
import type { Sale } from './positions'
import { assetsDeclaration, darfDueDate, darfs, declarationCode, incomeSummary, largeDividendMonths, monthlyTax, progressiveTax, taxYears } from './tax'

const sale = (p: Partial<Sale>): Sale => ({ id: Math.random().toString(36), key: 'k', ticker: 'PETR4', assetClass: 'stock', date: '2026-01-10', quantity: 1, gross: 1000, proceeds: 1000, cost: 900, result: 100, excess: 0, ...p })
const op = (p: Partial<Investment>): Investment => ({ id: Math.random().toString(36), ticker: 'PETR4', assetClass: 'stock', quantity: 10, averagePrice: 10, purchaseDate: '2025-05-01', ...p })
/** Intl formata dinheiro com espaço inseparável depois do símbolo. */
const nb = (s: string) => s.replace(/R\$ /g, 'R$\u00a0')
const div = (p: Partial<Dividend>): Dividend => ({ id: Math.random().toString(36), ticker: 'ITUB4', kind: 'dividend', amount: 100, date: '2026-03-10', ...p })

describe('progressiveTax (cripto)', () => {
  it('cada faixa só incide sobre a parte do ganho dentro dela', () => {
    expect(progressiveTax(1000)).toBe(150)
    expect(progressiveTax(6_000_000)).toBe(925_000) // 5 mi × 15% + 1 mi × 17,5%
    expect(progressiveTax(0)).toBe(0)
  })
})

describe('monthlyTax', () => {
  const rows = monthlyTax([
    sale({ date: '2026-01-10', gross: 15_000, result: 3000 }),                     // ações isentas (até 20 mil)
    sale({ date: '2026-02-10', gross: 30_000, result: -2000 }),                    // prejuízo
    sale({ date: '2026-03-10', gross: 25_000, result: 5000 }),                     // abate o prejuízo
    sale({ date: '2026-03-12', assetClass: 'fii', ticker: 'HGLG11', gross: 1000, result: 100 }),
    sale({ date: '2026-03-15', assetClass: 'crypto', ticker: 'BTC', gross: 40_000, result: 1000 }),
    sale({ date: '2026-04-10', assetClass: 'crypto', ticker: 'BTC', gross: 30_000, result: 5000 }), // cripto isenta
    sale({ date: '2026-04-11', gross: 5000, result: -300 }),                       // prejuízo em mês isento também acumula
    sale({ date: '2026-04-12', assetClass: 'fixed-income', ticker: 'CDB', gross: 9e6, result: 9e5 }), // fora: IR na fonte
  ])
  it('isenção, compensação de prejuízo e alíquotas por classe', () => {
    expect(rows.map((r) => [r.month, r.bucket, r.exempt, r.lossUsed, r.lossAfter, r.base, r.tax])).toEqual([
      ['2026-01', 'stock', true, 0, 0, 0, 0],
      ['2026-02', 'stock', false, 0, 2000, 0, 0],
      ['2026-03', 'stock', false, 2000, 0, 3000, 450],
      ['2026-03', 'fii', false, 0, 0, 100, 20],
      ['2026-03', 'crypto', false, 0, 0, 1000, 150],
      ['2026-04', 'stock', true, 0, 300, 0, 0],
      ['2026-04', 'crypto', true, 0, 0, 0, 0],
    ])
  })
  it('vendas do mesmo mês e classe somam para o limite de isenção', () => {
    const r = monthlyTax([sale({ gross: 12_000, result: 100 }), sale({ gross: 12_000, result: 100 })])
    expect(r).toEqual([expect.objectContaining({ sales: 24_000, result: 200, exempt: false, tax: 30 })])
  })
  it('prejuízo de ações não compensa FII', () => {
    const r = monthlyTax([sale({ date: '2026-01-01', gross: 30_000, result: -1000 }), sale({ date: '2026-02-01', assetClass: 'fii', result: 500 })])
    expect(r[1]).toMatchObject({ bucket: 'fii', lossUsed: 0, base: 500, tax: 100 })
  })

  it('DARF por mês e código; abaixo de R$ 10 acumula para o próximo', () => {
    expect(darfs(rows)).toEqual([
      { month: '2026-03', code: '4600', tax: 150, carried: 0, total: 150, payable: true, dueDate: '2026-04-30' },
      { month: '2026-03', code: '6015', tax: 470, carried: 0, total: 470, payable: true, dueDate: '2026-04-30' },
    ])
    const small = darfs(monthlyTax([
      sale({ date: '2026-05-05', assetClass: 'fii', result: 30 }), // 20% = 6
      sale({ date: '2026-06-05', assetClass: 'fii', result: 25 }), // 5 + 6 acumulado = 11
    ]))
    expect(small.map((d) => [d.month, d.tax, d.carried, d.total, d.payable])).toEqual([['2026-05', 6, 0, 6, false], ['2026-06', 5, 6, 11, true]])
  })
  it('vencimento: último dia útil do mês seguinte', () => {
    expect(darfDueDate('2026-01')).toBe('2026-02-27') // 28/02/2026 é sábado
    expect(darfDueDate('2026-11')).toBe('2026-12-31')
  })
})

describe('bens e direitos', () => {
  it('grupo e código por classe', () => {
    expect(declarationCode({ assetClass: 'stock', ticker: 'PETR4' })).toMatchObject({ group: '03', code: '01' })
    expect(declarationCode({ assetClass: 'fii', ticker: 'HGLG11' })).toMatchObject({ group: '07', code: '03' })
    expect(declarationCode({ assetClass: 'crypto', ticker: 'BTC' })).toMatchObject({ group: '08', code: '01' })
    expect(declarationCode({ assetClass: 'crypto', ticker: 'ETH' })).toMatchObject({ group: '08', code: '02' })
    expect(declarationCode({ assetClass: 'crypto', ticker: 'USDT' })).toMatchObject({ group: '08', code: '03' })
    expect(declarationCode({ assetClass: 'fixed-income', ticker: 'LCA', fixed: { indexer: 'cdi', rate: 95, taxExempt: true } })).toMatchObject({ group: '04', code: '03' })
    expect(declarationCode({ assetClass: 'fixed-income', ticker: 'CDB' })).toMatchObject({ group: '04', code: '02' })
  })
  it('custo em 31/12 do ano anterior e do ano; o que foi vendido no ano fica com zero', () => {
    const rows = assetsDeclaration([
      op({ quantity: 10, averagePrice: 10, purchaseDate: '2025-05-01' }),
      op({ quantity: 10, averagePrice: 20, purchaseDate: '2026-03-01' }),
      op({ ticker: 'VALE3', quantity: 5, averagePrice: 60, purchaseDate: '2025-02-01' }),
      op({ ticker: 'VALE3', kind: 'sell', quantity: 5, averagePrice: 70, purchaseDate: '2026-08-01' }),
      op({ ticker: 'BBAS3', purchaseDate: '2027-01-05' }),
    ], 2026)
    expect(rows.map((r) => [r.ticker, r.previous, r.current, r.quantity])).toEqual([['PETR4', 100, 300, 20], ['VALE3', 300, 0, 0]])
    expect(rows[0]!.description).toBe(nb('20 unidade(s) de PETR4 (ação), preço médio de R$ 15,00. Custo total de R$ 300,00.'))
    expect(rows[1]!.description).toBe('VALE3: vendido em 2026.')
  })
})

describe('rendimentos do ano', () => {
  it('separa isentos e tributação exclusiva, só do ano escolhido', () => {
    const rows = monthlyTax([sale({ date: '2026-01-10', gross: 15_000, result: 3000 }), sale({ date: '2025-01-10', gross: 15_000, result: 999 })])
    const s = incomeSummary([
      div({ amount: 100 }), div({ kind: 'income', ticker: 'HGLG11', amount: 50 }),
      div({ kind: 'jcp', amount: 85, withheld: 15 }), div({ kind: 'other', amount: 10 }),
      div({ amount: 1000, date: '2025-03-10' }),
    ], rows, 2026)
    expect(s.exempt.map((l) => [l.label, l.amount])).toEqual([
      ['Dividendos', 100], ['Rendimentos de FII', 50], [nb('Lucro com ações em meses com vendas até R$ 20.000,00'), 3000],
    ])
    expect(s.exclusive).toEqual([{ label: 'Juros sobre capital próprio (JCP)', amount: 85, withheld: 15 }])
    expect(s.other).toEqual({ amount: 10, withheld: 0 })
  })
  it('alerta de dividendos acima de R$ 50 mil por empresa no mês (a partir de 2026)', () => {
    expect(largeDividendMonths([
      div({ amount: 30_000 }), div({ amount: 25_000, ticker: 'itub4' }),
      div({ amount: 49_000, ticker: 'BBAS3' }),
      div({ amount: 90_000, date: '2025-03-10' }),
      div({ kind: 'jcp', amount: 90_000 }),
    ])).toEqual([{ month: '2026-03', ticker: 'ITUB4', amount: 55_000 }])
  })
  it('anos disponíveis, do mais recente', () => {
    expect(taxYears([op({ purchaseDate: '2024-01-01' })], [div({ date: '2025-01-01' })], 2026)).toEqual([2026, 2025, 2024])
  })
})
