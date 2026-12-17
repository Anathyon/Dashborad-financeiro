import { formatBRL, formatCompact, formatPct, formatQuantity, plural } from './format'

describe('formatBRL', () => {
  it('formata em reais com separadores brasileiros', () => {
    expect(formatBRL(1234.5)).toMatch(/^R\$\s1\.234,50$/)
  })
  it('valores inválidos não viram "R$ NaN"', () => {
    for (const v of [NaN, Infinity, -Infinity]) expect(formatBRL(v)).toBe('—')
  })
  it('negativo minúsculo não vira "-R$ 0,00"', () => {
    expect(formatBRL(-0.001)).toMatch(/^R\$\s0,00$/)
    expect(formatBRL(-5)).toMatch(/^-R\$\s5,00$/)
  })
})

describe('formatPct', () => {
  it('usa vírgula decimal e as casas pedidas', () => {
    expect(formatPct(15.6667)).toBe('15,67%')
    expect(formatPct(80, 1)).toBe('80,0%')
  })
  it('separa milhares', () => {
    expect(formatPct(1234.5)).toBe('1.234,50%')
  })
  it('não exibe "-0,00%"', () => {
    expect(formatPct(-0.001)).toBe('0,00%')
    expect(formatPct(-0.5)).toBe('-0,50%')
  })
  it('valores inválidos viram "—"', () => {
    expect(formatPct(NaN)).toBe('—')
  })
})

describe('formatCompact', () => {
  it('abrevia valores de eixo', () => {
    expect(formatCompact(0)).toBe('0')
    expect(formatCompact(75)).toBe('75')
    // o Intl separa número e sufixo com espaço não separável (NBSP), que \s cobre
    expect(formatCompact(1500)).toMatch(/^1,5\smil$/)
    expect(formatCompact(2_000_000)).toMatch(/^2\smi/)
  })
})

describe('formatQuantity', () => {
  it('usa vírgula decimal e separa milhares, sem zeros à toa', () => {
    expect(formatQuantity(0.015)).toBe('0,015')
    expect(formatQuantity(1250)).toBe('1.250')
    expect(formatQuantity(100)).toBe('100')
    expect(formatQuantity(0.00000001)).toBe('0,00000001')
  })
  it('valores inválidos viram "—"', () => {
    expect(formatQuantity(NaN)).toBe('—')
  })
})

describe('plural', () => {
  it('singular só para 1, com separador de milhar', () => {
    expect(plural(1, 'lançamento', 'lançamentos')).toBe('1 lançamento')
    expect(plural(0, 'lançamento', 'lançamentos')).toBe('0 lançamentos')
    expect(plural(1200, 'linha', 'linhas')).toBe('1.200 linhas')
  })
})
