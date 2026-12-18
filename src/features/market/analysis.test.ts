import type { AssetDetail, CashDividend, PricePoint } from '@/api/market'
import {
  averageDailyTraded, buyAndHoldChecklist, cagr, dividendsByYear, dividendsPerShare12m, fairValues, inflationBetween, isIncomeDividend,
  latestPrice, monthlyClosings, periodReturns, pointAt, realReturn, returnSince, simulateInvestment, upcomingDividends,
} from './analysis'

const div = (comDate: string, rate: number, type = 'DIVIDENDO', paymentDate?: string): CashDividend => ({ type, rate, comDate, paymentDate })
const pt = (date: string, close: number, adjClose?: number, volume?: number): PricePoint => ({ date, close, adjClose, volume })

describe('proventos', () => {
  const divs = [
    div('2026-12-18', 0.5, 'JCP', '2027-03-10'),
    div('2026-06-10', 1, 'DIVIDENDO', '2026-06-30'),
    div('2025-12-17', 9, 'DIVIDENDO', '2025-12-30'), // fora: exatamente 12 meses antes de hoje
    div('2026-03-01', 5, 'AMORTIZAÇÃO', '2026-03-10'), // devolução de capital: fora do yield
    div('2025-06-01', 2, 'RENDIMENTO', '2025-06-15'),
  ]

  it('soma os proventos por ação dos últimos 12 meses pela data-com, sem amortização', () => {
    expect(dividendsPerShare12m(divs, '2026-12-17')).toBe(1)
    expect(dividendsPerShare12m(divs, '2026-12-18')).toBe(1.5)
    expect(isIncomeDividend(div('2026-01-01', 1, 'AMORTIZAÇÃO'))).toBe(false)
    expect(isIncomeDividend(div('2026-01-01', 1, 'RENDIMENTO'))).toBe(true)
  })

  it('próximos: os ainda não pagos e os anunciados sem data de pagamento, do mais próximo ao mais distante', () => {
    const next = upcomingDividends([...divs, div('2026-11-30', 0.2, 'DIVIDENDO'), div('2026-01-30', 0.3, 'DIVIDENDO')], '2026-12-17')
    expect(next.map((d) => [d.comDate, d.paymentDate])).toEqual([['2026-12-18', '2027-03-10'], ['2026-11-30', undefined]])
  })

  it('por ano, com o yield sobre o fechamento do ano (hoje, no ano corrente)', () => {
    const prices = [pt('2025-06-01', 18), pt('2025-12-01', 20), pt('2026-12-01', 25)]
    expect(dividendsByYear(divs, prices, '2026-12-17', 3)).toEqual([
      { year: 2025, total: 11, yield: 11 / 20 },
      { year: 2026, total: 1, yield: 1 / 25 }, // o JCP de 18/12 ainda não tem data-com passada
    ])
  })
})

describe('rentabilidade', () => {
  const daily = [pt('2025-12-16', 10, 9), pt('2026-09-17', 11, 10.5), pt('2026-11-17', 12, 11.6), pt('2026-12-17', 12, 12)]

  it('ponto na data é o último até ela', () => {
    expect(pointAt(daily, '2026-10-01')?.date).toBe('2026-09-17')
    expect(pointAt(daily, '2020-01-01')).toBeUndefined()
  })

  it('com proventos usa o fechamento ajustado; sem, só a cotação', () => {
    expect(returnSince(daily, '2025-12-17')).toBeCloseTo(12 / 9 - 1)
    expect(returnSince(daily, '2025-12-17', false)).toBeCloseTo(0.2)
  })

  it('fechamento mensal: o candle fecha na véspera do seguinte, e o último fecha hoje', () => {
    expect(monthlyClosings([pt('2026-10-01', 1), pt('2026-11-03', 2), pt('2026-12-01', 3)], '2026-12-17').map((p) => p.date))
      .toEqual(['2026-11-02', '2026-11-30', '2026-12-17'])
  })

  it('inflação acumulada dos meses do período e retorno real', () => {
    const ipca = [{ date: '2026-09-01', value: 1 }, { date: '2026-10-01', value: 1 }, { date: '2026-11-01', value: 1 }, { date: '2026-12-01', value: 9 }]
    expect(inflationBetween(ipca, '2026-09-17', '2026-12-17')).toBeCloseTo(1.01 ** 3 - 1)
    expect(inflationBetween([], '2026-09-17', '2026-12-17')).toBeUndefined()
    expect(realReturn(0.1, 0.1)).toBeCloseTo(0)
  })

  it('períodos: diário até 1 ano, mensal acima; vazio quando o ativo é mais novo que o período', () => {
    const monthly = [pt('2024-11-30', 5, 4), pt('2025-12-16', 10, 9), pt('2026-12-17', 12, 12)]
    const rows = periodReturns(daily, monthly, [], '2026-12-17')
    expect(rows.map((r) => [r.label, r.nominal === undefined ? null : Number(r.nominal.toFixed(4))])).toEqual([
      ['1 mês', Number((12 / 11.6 - 1).toFixed(4))],
      ['3 meses', Number((12 / 10.5 - 1).toFixed(4))],
      ['1 ano', Number((12 / 9 - 1).toFixed(4))],
      ['2 anos', 2], // 12 / 4 − 1
      ['5 anos', null],
      ['10 anos', null],
    ])
    expect(rows[0]!.real).toBeUndefined() // sem IPCA, sem retorno real
  })

  it('sem a série diária, 1 e 3 meses ficam vazios (a mensal erraria por até um mês); 1 ano usa a mensal', () => {
    const monthly = [pt('2025-12-16', 10, 9), pt('2026-11-30', 11, 11), pt('2026-12-17', 12, 12)]
    const rows = periodReturns([], monthly, [], '2026-12-17')
    expect(rows.slice(0, 3).map((r) => r.nominal === undefined ? null : Number(r.nominal.toFixed(4)))).toEqual([null, null, Number((12 / 9 - 1).toFixed(4))])
  })

  it('cotação: último fechamento diário, variação contra o pregão anterior e faixa do período; sem a diária, a dos fundamentos', () => {
    const recent = [pt('2026-12-15', 10), pt('2026-12-16', 8), pt('2026-12-17', 9)]
    expect(latestPrice(recent)).toEqual({ price: 9, change: 9 / 8 - 1, date: '2026-12-17', low: 8, high: 10 })
    expect(latestPrice(undefined, { price: 20, changePct: 1.5, time: '2026-12-17T13:00:00.000Z', yearLow: 15, yearHigh: 25 }))
      .toEqual({ price: 20, change: 0.015, date: '2026-12-17', low: 15, high: 25 })
    expect(latestPrice([], undefined)).toBeUndefined()
  })

  it('simulação: só a cotação e com proventos reinvestidos', () => {
    const sim = simulateInvestment(daily, 1000, '2025-12-17')
    expect(sim?.start.date).toBe('2025-12-16')
    expect(sim?.priceOnly).toBeCloseTo(1200)
    expect(sim?.withDividends).toBeCloseTo(1000 * 12 / 9)
    expect(simulateInvestment(daily, 0, '2025-12-17')).toBeUndefined()
    expect(simulateInvestment([], 1000, '2025-12-17')).toBeUndefined()
  })

  it('liquidez média diária = média de preço × quantidade', () => {
    expect(averageDailyTraded([pt('2026-12-16', 10, undefined, 100), pt('2026-12-17', 20, undefined, 300), pt('2026-12-18', 1)])).toBe((1000 + 6000) / 2)
    expect(averageDailyTraded([pt('2026-12-17', 1)])).toBeUndefined()
  })
})

describe('crescimento, checklist e preço justo', () => {
  const income = [2020, 2021, 2022, 2023, 2024, 2025].map((year, i) => ({ year, revenue: 100 * 1.1 ** i, netIncome: i === 2 ? -1 : 10 + i }))

  it('CAGR de 5 anos; sem base positiva não existe', () => {
    expect(cagr(income, 'revenue')).toBeCloseTo(0.1)
    expect(cagr(income.slice(-3), 'revenue')).toBeUndefined()
    expect(cagr([{ year: 2020, netIncome: -5 }, { year: 2025, netIncome: 10 }], 'netIncome')).toBeUndefined()
  })

  it('checklist marca o que passa, o que não passa e o que não tem dado', () => {
    const asset: AssetDetail = { symbol: 'X', name: 'X', kind: 'stock', income, dividends: [], monthly: [], financial: { roe: 0.2 } }
    const yearly = [2021, 2022, 2023, 2024, 2025].map((year) => ({ year, total: 1, yield: 0.06 }))
    const list = buyAndHoldChecklist(asset, { yearly, firstTrade: '2010-01-04', avgTraded: 5_000_000, today: '2026-12-17' })
    expect(Object.fromEntries(list.map((i) => [i.label, i.ok]))).toEqual({
      'Mais de 5 anos na Bolsa': true,
      'Lucro em todos os últimos 5 anos': false, // prejuízo em 2022
      'ROE acima de 10%': true,
      'Dívida líquida menor que o patrimônio': undefined,
      'Proventos acima de 5% ao ano (média de 5 anos)': true,
      'Receita cresceu nos últimos 5 anos': true,
      'Lucro cresceu nos últimos 5 anos': true,
      'Liquidez média acima de R$ 2 milhões por dia': true,
    })
  })

  it('Graham só para ações com lucro e patrimônio; Bazin com os proventos de 12 meses', () => {
    expect(fairValues(2, 10, 1.2, 'stock')).toEqual({ graham: Math.sqrt(22.5 * 2 * 10), bazin: 20 })
    expect(fairValues(-2, 10, 0, 'stock')).toEqual({ graham: undefined, bazin: undefined })
    expect(fairValues(2, 10, 0.6, 'fii').graham).toBeUndefined()
  })
})

describe('formatação', () => {
  it('CNPJ, primeira maiúscula e tipo pelo código', async () => {
    const { formatCnpj, capitalize, assetTypeLabel } = await import('./format')
    expect(formatCnpj('11728688000147')).toBe('11.728.688/0001-47')
    expect(formatCnpj('11.728.688/0001-47')).toBe('11.728.688/0001-47')
    expect(formatCnpj('123')).toBe('123')
    expect(formatCnpj(undefined)).toBe('—')
    expect(capitalize('tijolo')).toBe('Tijolo')
    expect(capitalize(undefined)).toBe('—')
    expect(['PETR3', 'PETR4', 'TAEE11', 'AAPL34', 'XPTO9'].map((t) => assetTypeLabel(t))).toEqual(['Ação ordinária (ON)', 'Ação preferencial (PN)', 'Unit ou ETF', 'BDR', 'Ativo da B3'])
    expect(assetTypeLabel('HGLG11', 'fii')).toBe('Fundo imobiliário')
  })
})

describe('eixo do gráfico de cotação', () => {
  it('uma marca por mês (ou por ano no histórico completo), sem repetir, no máximo 8', async () => {
    const { axisTicks } = await import('./analysis')
    const days = ['2026-01-05', '2026-01-20', '2026-02-02', '2026-02-27', '2026-03-02'].map((date) => ({ date, close: 1 }))
    expect(axisTicks(days, '1y')).toEqual(['2026-01-05', '2026-02-02', '2026-03-02'])
    expect(axisTicks(days, '1mo')).toBeUndefined()
    const months = Array.from({ length: 24 }, (_, i) => ({ date: `${2001 + Math.floor(i / 2)}-0${(i % 2) + 1}-01`, close: 1 }))
    const years = axisTicks(months, 'max')!
    expect(years.length).toBeLessThanOrEqual(8)
    expect(new Set(years.map((d) => d.slice(0, 4))).size).toBe(years.length)
  })
})
