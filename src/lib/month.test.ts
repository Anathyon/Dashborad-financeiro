import { currentMonth, MONTH_RE, monthLabel, shiftMonth } from './month'

describe('month', () => {
  it('currentMonth usa o fuso local', () => {
    expect(currentMonth(new Date(2026, 11, 31, 23, 59))).toBe('2026-12')
    expect(currentMonth(new Date(2027, 0, 1, 0, 0))).toBe('2027-01')
  })
  it('shiftMonth cruza a virada de ano nos dois sentidos', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
    expect(shiftMonth('2026-03', -14)).toBe('2025-01')
  })
  it('monthLabel escreve o mês por extenso em português', () => {
    expect(monthLabel('2026-12')).toBe('dezembro de 2026')
    expect(monthLabel('2026-03')).toBe('março de 2026')
  })
  it('MONTH_RE valida o formato', () => {
    expect(MONTH_RE.test('2026-12')).toBe(true)
    for (const bad of ['2026-13', '2026-00', '26-12', '2026-1', '', '2026-12-01']) expect(MONTH_RE.test(bad)).toBe(false)
  })
})
