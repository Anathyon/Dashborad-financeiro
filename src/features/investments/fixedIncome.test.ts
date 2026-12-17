import { describeTerms, estimateFixedIncome, indexFactors, regressiveRate, seriesFor } from './fixedIncome'

describe('regressiveRate', () => {
  it.each([[0, 22.5], [180, 22.5], [181, 20], [360, 20], [361, 17.5], [720, 17.5], [721, 15], [5000, 15]])('%i dias → %f%%', (days, pct) => {
    expect(regressiveRate(days)).toBe(pct)
  })
})

describe('estimateFixedIncome', () => {
  const pre = { indexer: 'pre' as const, rate: 10, taxExempt: false }
  it('prefixado: valor bruto, IR pela tabela regressiva e líquido', () => {
    const e = estimateFixedIncome([{ date: '2025-01-01', cost: 1000 }], pre, indexFactors({}), '2026-01-01')
    expect(e).toEqual({ gross: 1100, tax: 17.5, net: 1082.5, through: '2026-01-01' }) // 365 dias → 17,5%
  })
  it('isento: sem IR', () => {
    expect(estimateFixedIncome([{ date: '2025-01-01', cost: 1000 }], { ...pre, taxExempt: true }, indexFactors({}), '2026-01-01')).toMatchObject({ tax: 0, net: 1100 })
  })
  it('depois do vencimento para de render', () => {
    const e = estimateFixedIncome([{ date: '2025-01-01', cost: 1000 }], { ...pre, maturityDate: '2025-07-01' }, indexFactors({}), '2026-06-01')!
    expect(e.through).toBe('2025-07-01')
    expect(e.gross).toBe(Math.round(1000 * 1.1 ** (181 / 365) * 100) / 100)
  })
  it('CDI: usa a série diária e cada compra tem o próprio prazo de IR', () => {
    const cdi = [{ date: '2026-01-02', value: 0.05 }, { date: '2026-01-05', value: 0.05 }]
    const e = estimateFixedIncome([{ date: '2026-01-02', cost: 1000 }], { indexer: 'cdi', rate: 100, taxExempt: false }, indexFactors({ cdi }), '2026-01-06')
    expect(e).toEqual({ gross: 1001, tax: 0.23, net: 1000.77, through: '2026-01-06' }) // ganho de R$ 1,00 × 22,5%
  })
  it('sem a série do índice ou sem compras: null (a tela usa o custo)', () => {
    expect(estimateFixedIncome([{ date: '2026-01-02', cost: 1000 }], { indexer: 'cdi', rate: 100, taxExempt: false }, indexFactors({}), '2026-01-06')).toBeNull()
    expect(estimateFixedIncome([], pre, indexFactors({}), '2026-01-06')).toBeNull()
  })
  it('IPCA + taxa', () => {
    const ipca = [{ date: '2025-01-01', value: 0.5 }]
    const e = estimateFixedIncome([{ date: '2025-01-01', cost: 1000 }], { indexer: 'ipca', rate: 6, taxExempt: true }, indexFactors({ ipca }), '2026-01-01')!
    expect(e.gross).toBe(Math.round(1000 * 1.005 ** 12 * 1.06 * 100) / 100)
  })
  it('seriesFor diz quais séries buscar', () => {
    expect(seriesFor('cdi')).toEqual(['cdi'])
    expect(seriesFor('pre')).toEqual([])
  })
})

describe('describeTerms', () => {
  it('texto curto das condições', () => {
    expect(describeTerms({ indexer: 'cdi', rate: 110, taxExempt: false })).toBe('110% do CDI')
    expect(describeTerms({ indexer: 'ipca', rate: 6.25, maturityDate: '2035-05-15', taxExempt: false })).toBe('IPCA + 6,25% · vence 15/05/2035')
    expect(describeTerms({ indexer: 'pre', rate: 12.5, taxExempt: true })).toBe('12,5% ao ano · isento de IR')
    expect(describeTerms({ indexer: 'selic', rate: 100, taxExempt: false })).toBe('100% da Selic')
  })
})
