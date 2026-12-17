import type { Investment } from '@/db'
import { allocationByClass, buildLedger, buildPositions, costByMonth, markPosition, operationValues, valuePosition } from './positions'

let seq = 0
const inv = (p: Partial<Investment>): Investment => ({ id: `op${String(seq++).padStart(4, '0')}`, ticker: 'PETR4', assetClass: 'stock', quantity: 10, averagePrice: 40, purchaseDate: '2026-12-01', ...p })
const sell = (p: Partial<Investment>) => inv({ kind: 'sell', ...p })

describe('buildPositions', () => {
  it('soma compras do mesmo ativo e calcula o preço médio ponderado', () => {
    // 10 a R$ 40 + 30 a R$ 60 = R$ 2.200 / 40 = R$ 55,00
    const p = buildPositions([inv({ quantity: 10, averagePrice: 40 }), inv({ quantity: 30, averagePrice: 60 })])[0]!
    expect(p).toMatchObject({ ticker: 'PETR4', quantity: 40, cost: 2200, currency: 'BRL', realized: 0 })
    expect(p.averagePrice).toBeCloseTo(55, 10)
    expect(p.lots).toHaveLength(2)
  })
  it('o financeiro de cada compra é arredondado a centavos e as frações de cripto não acumulam ruído', () => {
    const p = buildPositions([
      inv({ ticker: 'BTC', assetClass: 'crypto', quantity: 0.1, averagePrice: 350_000.55 }),
      inv({ ticker: 'BTC', assetClass: 'crypto', quantity: 0.2, averagePrice: 351_234.5678 }),
    ])[0]!
    expect(p.quantity).toBe(0.3) // 0,1 + 0,2 = 0,30000000000000004 em ponto flutuante
    expect(p.cost).toBe(105_246.97) // 35.000,06 (de 35.000,055) + 70.246,91 (de 70.246,91356)
  })
  it('as taxas da compra entram no custo e no preço médio', () => {
    const p = buildPositions([inv({ quantity: 100, averagePrice: 10, fees: 4.9 })])[0]!
    expect(p.cost).toBe(1004.9)
    expect(p.averagePrice).toBeCloseTo(10.049, 10)
  })
  it('ignora diferença de caixa/espaços no código', () => {
    expect(buildPositions([inv({ ticker: 'petr4' }), inv({ ticker: ' PETR4 ' })])).toHaveLength(1)
  })
  it('mesmo código em classes diferentes são ativos diferentes', () => {
    expect(buildPositions([inv({ ticker: 'XPTO11', assetClass: 'fii' }), inv({ ticker: 'XPTO11', assetClass: 'stock' })])).toHaveLength(2)
  })
  it('ordena do maior para o menor valor investido', () => {
    const ps = buildPositions([inv({ ticker: 'AAAA3', quantity: 1, averagePrice: 10 }), inv({ ticker: 'BBBB3', quantity: 1, averagePrice: 500 })])
    expect(ps.map((p) => p.ticker)).toEqual(['BBBB3', 'AAAA3'])
  })
  it('lista vazia → nenhuma posição', () => {
    expect(buildPositions([])).toEqual([])
  })
})

describe('vendas (custo médio)', () => {
  it('a venda tira o custo médio da posição e registra o resultado', () => {
    // 100 a R$ 10 + 100 a R$ 20 → custo médio R$ 15; vende 50 a R$ 25 com R$ 5 de taxa
    const l = buildLedger([
      inv({ quantity: 100, averagePrice: 10, purchaseDate: '2026-01-10' }),
      inv({ quantity: 100, averagePrice: 20, purchaseDate: '2026-02-10' }),
      sell({ quantity: 50, averagePrice: 25, fees: 5, purchaseDate: '2026-03-10' }),
    ])
    const p = l.positions[0]!
    expect(p).toMatchObject({ quantity: 150, cost: 2250, realized: 495 })
    expect(p.averagePrice).toBeCloseTo(15, 10) // vender não muda o preço médio
    expect(l.sales).toEqual([expect.objectContaining({ date: '2026-03-10', quantity: 50, gross: 1250, proceeds: 1245, cost: 750, result: 495, excess: 0 })])
    expect(l.realized).toBe(495)
  })
  it('vender tudo zera o custo e a posição vai para as encerradas', () => {
    const l = buildLedger([inv({ quantity: 3, averagePrice: 10 }), sell({ quantity: 3, averagePrice: 8, purchaseDate: '2026-12-02' })])
    expect(l.positions).toEqual([])
    expect(l.closed).toEqual([expect.objectContaining({ ticker: 'PETR4', quantity: 0, cost: 0, realized: -6 })])
  })
  it('custo de terços não perde centavos: o que sai + o que fica = o que entrou', () => {
    const l = buildLedger([inv({ quantity: 3, averagePrice: 33.33 }), sell({ quantity: 1, averagePrice: 40, purchaseDate: '2026-12-02' })])
    expect(l.sales[0]!.cost + l.positions[0]!.cost).toBeCloseTo(99.99, 10)
    expect(l.positions[0]!.openBuys.reduce((s, b) => s + b.cost, 0)).toBeCloseTo(l.positions[0]!.cost, 10)
  })
  it('venda maior que a posição: só a parte existente conta e o excesso é avisado', () => {
    const l = buildLedger([inv({ quantity: 10, averagePrice: 10 }), sell({ quantity: 15, averagePrice: 12, purchaseDate: '2026-12-02' })])
    expect(l.sales[0]).toMatchObject({ quantity: 10, gross: 120, proceeds: 120, cost: 100, result: 20, excess: 5 })
  })
  it('no mesmo dia a compra vem antes da venda, qualquer que seja a ordem de registro', () => {
    const l = buildLedger([
      sell({ quantity: 10, averagePrice: 12, purchaseDate: '2026-12-02', createdAt: 1 }),
      inv({ quantity: 10, averagePrice: 10, purchaseDate: '2026-12-02', createdAt: 2 }),
    ])
    expect(l.sales[0]).toMatchObject({ result: 20, excess: 0 })
  })
  it('a carteira numa data passada ignora o que veio depois', () => {
    const ops = [inv({ quantity: 10, purchaseDate: '2025-06-01' }), inv({ quantity: 5, purchaseDate: '2026-01-02' })]
    expect(buildLedger(ops, '2025-12-31').positions[0]!.quantity).toBe(10)
    expect(buildLedger(ops, '2026-01-02').positions[0]!.quantity).toBe(15)
  })
  it('a venda reduz as compras em aberto na mesma proporção (base da renda fixa)', () => {
    const l = buildLedger([
      inv({ ticker: 'CDB X', assetClass: 'fixed-income', quantity: 1, averagePrice: 1000, purchaseDate: '2026-01-01', indexer: 'cdi', rate: 110 }),
      inv({ ticker: 'CDB X', assetClass: 'fixed-income', quantity: 1, averagePrice: 3000, purchaseDate: '2026-06-01', indexer: 'cdi', rate: 110 }),
      sell({ ticker: 'CDB X', assetClass: 'fixed-income', quantity: 1, averagePrice: 2100, purchaseDate: '2026-07-01' }),
    ])
    const p = l.positions[0]!
    expect(p.openBuys).toEqual([{ date: '2026-01-01', cost: 500 }, { date: '2026-06-01', cost: 1500 }])
    expect(p.fixed).toEqual({ indexer: 'cdi', rate: 110, maturityDate: undefined, taxExempt: false })
  })
})

describe('ativos no exterior', () => {
  it('custo em reais pela cotação do dólar de cada compra; preço médio em dólar', () => {
    const l = buildLedger([
      inv({ ticker: 'VOO', assetClass: 'foreign', quantity: 2, averagePrice: 500, fxRate: 5 }),
      inv({ ticker: 'VOO', assetClass: 'foreign', quantity: 2, averagePrice: 600, fxRate: 6, purchaseDate: '2026-12-05' }),
    ])
    const p = l.positions[0]!
    expect(p).toMatchObject({ currency: 'USD', quantity: 4, nativeCost: 2200, cost: 12_200, averagePrice: 550 })
  })
  it('a venda converte pelo dólar do dia da venda', () => {
    const l = buildLedger([
      inv({ ticker: 'VOO', assetClass: 'foreign', quantity: 2, averagePrice: 500, fxRate: 5 }),
      sell({ ticker: 'VOO', assetClass: 'foreign', quantity: 1, averagePrice: 500, fxRate: 6, purchaseDate: '2026-12-05' }),
    ])
    // mesmo preço em dólar, mas o dólar subiu: o ganho em reais é a variação cambial
    expect(l.sales[0]).toMatchObject({ gross: 3000, cost: 2500, result: 500 })
  })
  it('operationValues separa moeda do ativo e reais', () => {
    expect(operationValues(inv({ assetClass: 'foreign', quantity: 1, averagePrice: 100, fees: 1, fxRate: 5.5 }))).toEqual({ kind: 'buy', gross: 100, fees: 1, native: 101, brl: 555.5, grossBrl: 550 })
  })
})

describe('costByMonth', () => {
  it('custo das posições abertas no fim de cada mês', () => {
    const ops = [
      inv({ quantity: 10, averagePrice: 10, purchaseDate: '2026-01-15' }),
      inv({ quantity: 10, averagePrice: 20, purchaseDate: '2026-03-31' }),
      sell({ quantity: 20, averagePrice: 30, purchaseDate: '2026-04-02' }),
    ]
    expect([...costByMonth(ops, ['2026-04', '2026-01', '2026-02', '2026-03']).entries()]).toEqual([
      ['2026-01', 100], ['2026-02', 100], ['2026-03', 300], ['2026-04', 0],
    ])
  })
})

describe('valuePosition', () => {
  const p = buildPositions([inv({ quantity: 10, averagePrice: 40 })])[0]!
  it('com cotação: valor de mercado e resultado', () => {
    expect(valuePosition(p, { quote: 50 })).toEqual({ value: 500, result: 100, resultPct: 25, priced: true, source: 'quote' })
    expect(valuePosition(p, { quote: 30 })).toMatchObject({ result: -100, resultPct: -25 })
  })
  it('sem cotação: usa o custo e não inventa resultado', () => {
    expect(valuePosition(p)).toEqual({ value: 400, result: 0, resultPct: null, priced: false, source: 'cost' })
    expect(valuePosition(p, { quote: NaN }).priced).toBe(false)
  })
  it('ordem das fontes: cotação, preço informado, estimativa, custo', () => {
    expect(markPosition(p, { quote: 50, manual: 45, estimate: 1 })).toEqual({ value: 500, source: 'quote' })
    expect(markPosition(p, { manual: 45, estimate: 1 })).toEqual({ value: 450, source: 'manual' })
    expect(markPosition(p, { estimate: 410.5 })).toEqual({ value: 410.5, source: 'estimate' })
  })
  it('exterior: o preço informado em dólar vira reais pela cotação de hoje; sem cotação do dólar cai para o custo', () => {
    const voo = buildPositions([inv({ ticker: 'VOO', assetClass: 'foreign', quantity: 2, averagePrice: 500, fxRate: 5 })])[0]!
    expect(markPosition(voo, { manual: 550, usd: 6 })).toEqual({ value: 6600, source: 'manual' })
    expect(markPosition(voo, { manual: 550 })).toEqual({ value: 5000, source: 'cost' })
  })
})

describe('allocationByClass', () => {
  it('agrupa por classe com a participação em %', () => {
    const a = allocationByClass([
      { assetClass: 'stock', value: 600 }, { assetClass: 'stock', value: 200 },
      { assetClass: 'fii', value: 200 },
    ])
    expect(a).toEqual([
      { assetClass: 'stock', value: 800, share: 80 },
      { assetClass: 'fii', value: 200, share: 20 },
    ])
  })
  it('carteira vazia não divide por zero', () => {
    expect(allocationByClass([])).toEqual([])
    expect(allocationByClass([{ assetClass: 'other', value: 0 }])[0]!.share).toBe(0)
  })
})
