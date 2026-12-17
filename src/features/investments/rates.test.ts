import { dailyFactor, fixedFactor, monthlyFactor, priceFactor, productFactor } from './rates'

describe('dailyFactor (CDI, Selic)', () => {
  const points = [{ date: '2026-01-02', value: 0.05 }, { date: '2026-01-05', value: 0.05 }, { date: '2026-01-06', value: 0.05 }]
  it('acumula os dias úteis em [de, até)', () => {
    expect(dailyFactor(points)('2026-01-02', '2026-01-06')).toBeCloseTo(1.0005 ** 2, 12)
    expect(dailyFactor(points)('2026-01-02', '2026-01-07')).toBeCloseTo(1.0005 ** 3, 12)
  })
  it('percentual do índice: 110% do CDI', () => {
    expect(dailyFactor(points, 110)('2026-01-02', '2026-01-06')).toBeCloseTo((1 + 0.0005 * 1.1) ** 2, 12)
  })
  it('aplicação num fim de semana começa no primeiro dia útil; série curta demais vira NaN', () => {
    expect(dailyFactor(points)('2025-12-27', '2026-01-06')).toBeCloseTo(1.0005 ** 2, 12)
    expect(dailyFactor(points)('2025-12-20', '2026-01-06')).toBeNaN()
    expect(dailyFactor([])('2026-01-02', '2026-01-06')).toBeNaN()
  })
  it('período vazio ou invertido rende 1', () => {
    expect(dailyFactor(points)('2026-01-06', '2026-01-02')).toBe(1)
  })
})

describe('monthlyFactor (IPCA)', () => {
  const ipca = [{ date: '2026-01-01', value: 1 }, { date: '2026-02-01', value: 0.5 }]
  it('meses inteiros', () => {
    expect(monthlyFactor(ipca)('2026-01-01', '2026-02-01')).toBeCloseTo(1.01, 12)
    expect(monthlyFactor(ipca)('2026-01-01', '2026-03-01')).toBeCloseTo(1.01 * 1.005, 12)
  })
  it('mês parcial entra pela fração de dias', () => {
    expect(monthlyFactor(ipca)('2026-01-16', '2026-02-01')).toBeCloseTo(1.01 ** (16 / 31), 12)
  })
  it('mês ainda não divulgado usa a última taxa; antes da série, NaN', () => {
    expect(monthlyFactor(ipca)('2026-03-01', '2026-04-01')).toBeCloseTo(1.005, 12)
    expect(monthlyFactor(ipca)('2025-12-15', '2026-02-01')).toBeNaN()
  })
})

describe('fixedFactor, priceFactor e productFactor', () => {
  it('prefixado por dias corridos', () => {
    expect(fixedFactor(10)('2026-01-01', '2027-01-01')).toBeCloseTo(1.1, 12)
    expect(fixedFactor(10)('2026-01-01', '2026-01-01')).toBe(1)
  })
  it('índice de preços: último fechamento até a data', () => {
    const ibov = [{ date: '2026-01-31', close: 100 }, { date: '2026-02-28', close: 110 }, { date: '2026-03-16', close: 121 }]
    expect(priceFactor(ibov)('2026-01-31', '2026-03-16')).toBeCloseTo(1.21, 12)
    expect(priceFactor(ibov)('2026-02-15', '2026-03-16')).toBeCloseTo(1.21, 12)
    // antes do primeiro fechamento: usa ele se estiver perto (pontos mensais); muito antes, NaN
    expect(priceFactor(ibov)('2026-01-10', '2026-03-16')).toBeCloseTo(1.21, 12)
    expect(priceFactor(ibov)('2025-12-01', '2026-03-16')).toBeNaN()
  })
  it('IPCA + taxa é o produto dos dois fatores', () => {
    const f = productFactor(fixedFactor(10), fixedFactor(10))
    expect(f('2026-01-01', '2027-01-01')).toBeCloseTo(1.21, 12)
  })
})
