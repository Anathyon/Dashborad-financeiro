import { bazinCeilingPrice, gordonPrice, grahamFairPrice, marginOfSafety } from './fair-price'

describe('preço justo', () => {
  it('Graham: LPA 4 e VPA 25 → 47,43', () => {
    expect(grahamFairPrice(4, 25)).toBeCloseTo(47.434, 3)
  })
  it('Graham: lucro negativo → null', () => {
    expect(grahamFairPrice(-1, 10)).toBeNull()
  })
  it('Bazin: R$ 3,00 de dividendos a 6% → R$ 50', () => {
    expect(bazinCeilingPrice(3)).toBeCloseTo(50, 6)
  })
  it('Gordon: exige k > g', () => {
    expect(gordonPrice(2, 8, 10)).toBeNull()
    expect(gordonPrice(2, 10, 5)).toBeCloseTo(40, 6)
  })
  it('margem de segurança', () => {
    expect(marginOfSafety(50, 40)).toBeCloseTo(20, 6)
  })

  // Regressão: campos em branco chegam como NaN e antes resultavam em "R$ NaN" na tela.
  it('entradas vazias (NaN) ou infinitas não produzem preço', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(grahamFairPrice(bad, 25)).toBeNull()
      expect(grahamFairPrice(4, bad)).toBeNull()
      expect(bazinCeilingPrice(bad)).toBeNull()
      expect(bazinCeilingPrice(3, bad)).toBeNull()
      expect(gordonPrice(bad, 10, 5)).toBeNull()
      expect(gordonPrice(2, bad, 5)).toBeNull()
      expect(gordonPrice(2, 10, bad)).toBeNull()
    }
  })
  it('zero também não se aplica', () => {
    expect(grahamFairPrice(0, 25)).toBeNull()
    expect(bazinCeilingPrice(0)).toBeNull()
    expect(bazinCeilingPrice(3, 0)).toBeNull()
    expect(gordonPrice(0, 10, 5)).toBeNull()
  })
})
