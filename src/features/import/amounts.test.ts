import { describe, expect, it } from 'vitest'
import { cleanDescription, detectDecimal, parseAmount, parseStatementDate } from './amounts'

describe('parseAmount', () => {
  it.each([
    ['1.234,56', 1234.56],
    ['-1.234,56', -1234.56],
    ['1,234.56', 1234.56],
    ['R$ 1.234,56', 1234.56],
    ['-R$ 50,00', -50],
    ['R$ -50,00', -50],
    ['R$ 50,00', 50],
    ['(50,00)', -50],
    ['50,00 D', -50],
    ['50,00 C', 50],
    ['-10,00 D', -10], // o "D" decide: o menos repetido não vira entrada
    ['-10,00 C', 10],
    ['(10,00) D', -10],
    ['50,00-', -50],
    ['−50,00', -50],
    ['+12,5', 12.5],
    ['1234.5', 1234.5],
    ['1.234', 1234],
    ['1,234,567', 1234567],
    ['0,1', 0.1],
  ])('%s → %d', (raw, expected) => {
    expect(parseAmount(raw)).toBe(expected)
  })

  it.each(['', '-', 'abc', '12a', '1.2.3,4,5', 'R$'])('"%s" não é valor', (raw) => {
    expect(parseAmount(raw)).toBeNull()
  })

  it('usa o separador decimal da coluna quando ele é conhecido', () => {
    expect(parseAmount('1.234', '.')).toBe(1.23)
    expect(parseAmount('1.234', ',')).toBe(1234)
    expect(parseAmount('50.5', '.')).toBe(50.5)
    expect(parseAmount('-1234,56', ',')).toBe(-1234.56)
  })

  it('arredonda para centavos e recusa valores acima do limite das regras', () => {
    expect(parseAmount('10,005')).toBe(10005)
    expect(parseAmount('10.005', '.')).toBe(10.01)
    expect(parseAmount('1000000000000,00')).toBeNull()
  })
})

describe('detectDecimal', () => {
  it('escolhe o separador que aparece com 1 ou 2 dígitos no fim', () => {
    expect(detectDecimal(['-50,00', '1.234,56', '10'])).toBe(',')
    expect(detectDecimal(['-50.00', '1234.5', '10'])).toBe('.')
    expect(detectDecimal(['50,00 D', '(12,30)', '7,5-'])).toBe(',')
    expect(detectDecimal(['1.234', ''])).toBe(',')
  })
})

describe('parseStatementDate', () => {
  it.each([
    ['31/12/2026', '2026-12-31'],
    ['1/2/2026', '2026-02-01'],
    ['31/12/26', '2026-12-31'],
    ['31-12-2026', '2026-12-31'],
    ['31.12.2026', '2026-12-31'],
    ['2026-12-31', '2026-12-31'],
    ['2026/12/31', '2026-12-31'],
    ['2026-12-31T10:00:00', '2026-12-31'],
    ['31/12/2026 14:35', '2026-12-31'],
    ['20261231', '2026-12-31'],
    ['20261231120000[-3:BRT]', '2026-12-31'],
    ['29/02/2028', '2028-02-29'],
  ])('%s → %s', (raw, expected) => {
    expect(parseStatementDate(raw)).toBe(expected)
  })

  it.each(['31/02/2026', '29/02/2026', '13/13/2026', 'ontem', '', '2026-13-01', '12/2026'])('"%s" não é data', (raw) => {
    expect(parseStatementDate(raw)).toBeNull()
  })
})

describe('cleanDescription', () => {
  it('junta espaços e corta no limite do lançamento', () => {
    expect(cleanDescription('  PADARIA   SAO\tJOSE  ')).toBe('PADARIA SAO JOSE')
    expect(cleanDescription('x'.repeat(200))).toHaveLength(120)
  })
})
