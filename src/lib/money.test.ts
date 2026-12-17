import { formatMoney, fromCents, mulMoney, roundMoney, splitMoney, sumMoney, toBrl, toCents } from './money'

describe('toCents / fromCents', () => {
  it('converte reais em centavos inteiros sem erro de ponto flutuante', () => {
    expect(toCents(0.1 + 0.2)).toBe(30)
    expect(toCents(19.9)).toBe(1990)
    expect(toCents(1.005)).toBe(101) // 1,005 × 100 = 100,49999999999999 em ponto flutuante
    expect(toCents(8.325)).toBe(833)
    expect(toCents(1234567890.12)).toBe(123456789012)
  })
  it('arredonda empates para longe do zero, também nos negativos', () => {
    expect(toCents(-1.005)).toBe(-101)
    expect(toCents(-0.005)).toBe(-1)
    expect(toCents(0.004)).toBe(0)
  })
  it('ida e volta', () => {
    expect(fromCents(toCents(12.34))).toBe(12.34)
    expect(roundMoney(38.4567)).toBe(38.46)
  })
  it('valores não finitos continuam não finitos', () => {
    expect(Number.isNaN(toCents(NaN))).toBe(true)
  })
})

describe('sumMoney', () => {
  it('soma centavos exatos', () => {
    expect(sumMoney([0.1, 0.2])).toBe(0.3)
    expect(sumMoney(Array.from({ length: 10 }, () => 0.1))).toBe(1)
    expect(sumMoney([])).toBe(0)
  })
  it('um valor inválido contamina o total (nunca um total enganoso)', () => {
    expect(Number.isNaN(sumMoney([1, NaN, 2]))).toBe(true)
  })
  it('soma muitos lançamentos sem deriva', () => {
    // 10 mil lançamentos de R$ 0,07: em ponto flutuante simples o total sai 700.0000000000212
    expect(sumMoney(Array.from({ length: 10_000 }, () => 0.07))).toBe(700)
  })
})

describe('mulMoney', () => {
  it('arredonda o financeiro da operação para centavos', () => {
    expect(mulMoney(10, 38.4567)).toBe(384.57)
    expect(mulMoney(0.015, 250_000.55)).toBe(3750.01)
  })
})

describe('splitMoney', () => {
  it('as parcelas somam exatamente o total', () => {
    expect(splitMoney(100, 3)).toEqual([33.34, 33.33, 33.33])
    expect(sumMoney(splitMoney(100, 3))).toBe(100)
    expect(splitMoney(10, 4)).toEqual([2.5, 2.5, 2.5, 2.5])
    expect(sumMoney(splitMoney(0.05, 3))).toBe(0.05)
  })
  it('uma parcela devolve o total', () => {
    expect(splitMoney(59.9, 1)).toEqual([59.9])
  })
  it('rejeita número de parcelas inválido', () => {
    expect(() => splitMoney(10, 0)).toThrow(RangeError)
    expect(() => splitMoney(10, 2.5)).toThrow(RangeError)
  })
})

describe('formatMoney / toBrl', () => {
  it('formata em cada moeda no padrão pt-BR', () => {
    expect(formatMoney(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50')
    expect(formatMoney(1234.5, 'USD').replace(/\s/g, ' ')).toBe('US$ 1.234,50')
    expect(formatMoney(1234.5, 'EUR').replace(/\s/g, ' ')).toBe('€ 1.234,50')
    expect(formatMoney(NaN)).toBe('—')
  })
  it('converte para reais pela cotação; sem cotação vira NaN', () => {
    expect(toBrl(10, 'BRL', {})).toBe(10)
    expect(toBrl(10, 'USD', { USD: 5.5 })).toBe(55)
    expect(Number.isNaN(toBrl(10, 'EUR', { USD: 5.5 }))).toBe(true)
  })
})
