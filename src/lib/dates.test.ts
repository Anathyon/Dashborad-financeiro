import { addDaysIso, addMonthsIso, addYearsIso, brDate, clampDate, daysBetween, isIsoDateString, savedAtLabel, todayIso, yearMonth } from './dates'

describe('dates', () => {
  it('diz quando um dado foi salvo: hoje, ontem ou a data', () => {
    const now = new Date(2026, 11, 18, 16, 40)
    expect(savedAtLabel(new Date(2026, 11, 18, 9, 5).getTime(), now)).toBe('hoje às 09:05')
    expect(savedAtLabel(new Date(2026, 11, 17, 18, 30).getTime(), now)).toBe('ontem às 18:30')
    expect(savedAtLabel(new Date(2026, 11, 15, 16, 30).getTime(), now)).toBe('em 15/12 às 16:30')
    expect(savedAtLabel(new Date(2026, 11, 31, 23, 0).getTime(), new Date(2027, 0, 1, 8, 0))).toBe('ontem às 23:00')
  })
  it('formata e converte', () => {
    expect(brDate('2026-12-03')).toBe('03/12/2026')
    expect(todayIso(new Date(2026, 11, 3, 23, 59))).toBe('2026-12-03')
    expect(yearMonth('2026-02-28')).toEqual({ year: 2026, month: 2 })
  })
  it('soma dias, meses e anos pelo calendário', () => {
    expect(addDaysIso('2026-12-30', 3)).toBe('2027-01-02')
    expect(addMonthsIso('2026-11-15', 2)).toBe('2027-01-15')
    expect(addYearsIso('2028-02-29', 1)).toBe('2029-02-28')
  })
  it('somar meses não estoura o fim do mês', () => {
    expect(addMonthsIso('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonthsIso('2028-01-31', 1)).toBe('2028-02-29')
    // somando a partir da data original não há deriva: 31/01 + 2 meses = 31/03 (e não 28/03)
    expect(addMonthsIso('2026-01-31', 2)).toBe('2026-03-31')
  })
  it('clampDate limita ao último dia do mês', () => {
    expect(clampDate(2026, 2, 31)).toBe('2026-02-28')
    expect(clampDate(2028, 2, 31)).toBe('2028-02-29')
    expect(clampDate(2026, 4, 31)).toBe('2026-04-30')
    expect(clampDate(2026, 12, 5)).toBe('2026-12-05')
  })
  it('conta dias corridos', () => {
    expect(daysBetween('2026-12-01', '2026-12-31')).toBe(30)
    expect(daysBetween('2026-12-31', '2026-12-01')).toBe(-30)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
  })
  it('valida datas', () => {
    expect(isIsoDateString('2026-02-28')).toBe(true)
    expect(isIsoDateString('2026-02-30')).toBe(false)
    expect(isIsoDateString('03/12/2026')).toBe(false)
  })
})
