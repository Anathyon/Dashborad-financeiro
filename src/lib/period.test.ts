import { describe, expect, it } from 'vitest'
import { inPeriod, isWholeMonths, monthPeriod, monthsOf, periodFromParams, periodLabel, presetPeriod, previousPeriod, sameLastYear } from './period'

describe('presetPeriod', () => {
  it.each([
    ['month', { from: '2026-12-01', to: '2026-12-31' }],
    ['last-month', { from: '2026-11-01', to: '2026-11-30' }],
    ['3m', { from: '2026-10-01', to: '2026-12-31' }],
    ['12m', { from: '2026-01-01', to: '2026-12-31' }],
    ['year', { from: '2026-01-01', to: '2026-12-31' }],
    ['last-year', { from: '2025-01-01', to: '2025-12-31' }],
    ['custom', { from: '2026-12-01', to: '2026-12-31' }],
  ] as const)('%s a partir de 15/12/2026', (preset, expected) => {
    expect(presetPeriod(preset, '2026-12-15')).toEqual(expected)
  })

  it('atravessa a virada do ano e meses curtos', () => {
    expect(presetPeriod('last-month', '2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' })
    expect(presetPeriod('12m', '2026-03-31')).toEqual({ from: '2025-04-01', to: '2026-03-31' })
    expect(presetPeriod('last-month', '2028-03-31')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  })
})

describe('isWholeMonths / monthsOf / inPeriod', () => {
  it('reconhece meses inteiros (inclusive fevereiro bissexto)', () => {
    expect(isWholeMonths({ from: '2026-02-01', to: '2026-02-28' })).toBe(true)
    expect(isWholeMonths({ from: '2028-02-01', to: '2028-02-28' })).toBe(false)
    expect(isWholeMonths({ from: '2026-12-01', to: '2026-12-15' })).toBe(false)
    expect(isWholeMonths({ from: '2026-12-02', to: '2026-12-31' })).toBe(false)
  })

  it('lista os meses tocados e testa as pontas inclusive', () => {
    expect(monthsOf({ from: '2025-11-15', to: '2026-02-03' })).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
    expect(inPeriod('2026-12-01', { from: '2026-12-01', to: '2026-12-31' })).toBe(true)
    expect(inPeriod('2026-12-31', { from: '2026-12-01', to: '2026-12-31' })).toBe(true)
    expect(inPeriod('2027-01-01', { from: '2026-12-01', to: '2026-12-31' })).toBe(false)
  })
})

describe('previousPeriod', () => {
  it('meses inteiros comparam com os meses inteiros anteriores', () => {
    expect(previousPeriod({ from: '2026-12-01', to: '2026-12-31' })).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(previousPeriod({ from: '2026-03-01', to: '2026-03-31' })).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(previousPeriod({ from: '2026-10-01', to: '2026-12-31' })).toEqual({ from: '2026-07-01', to: '2026-09-30' })
    expect(previousPeriod({ from: '2026-01-01', to: '2026-12-31' })).toEqual({ from: '2025-01-01', to: '2025-12-31' })
  })

  it('um intervalo qualquer compara com o mesmo número de dias logo antes', () => {
    expect(previousPeriod({ from: '2026-12-10', to: '2026-12-15' })).toEqual({ from: '2026-12-04', to: '2026-12-09' })
    expect(previousPeriod({ from: '2026-03-01', to: '2026-03-01' })).toEqual({ from: '2026-02-28', to: '2026-02-28' })
  })
})

describe('sameLastYear', () => {
  it('desloca um ano, mantendo meses inteiros e o 29 de fevereiro', () => {
    expect(sameLastYear({ from: '2026-12-01', to: '2026-12-31' })).toEqual({ from: '2025-12-01', to: '2025-12-31' })
    expect(sameLastYear({ from: '2028-02-01', to: '2028-02-29' })).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(sameLastYear({ from: '2027-02-01', to: '2027-02-28' })).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(sameLastYear({ from: '2028-02-29', to: '2028-03-05' })).toEqual({ from: '2027-02-28', to: '2027-03-05' })
  })
})

describe('periodLabel', () => {
  it.each([
    [{ from: '2026-12-01', to: '2026-12-31' }, 'Dezembro de 2026'],
    [{ from: '2026-01-01', to: '2026-12-31' }, '2026'],
    [{ from: '2026-10-01', to: '2026-12-31' }, 'Out a dez de 2026'],
    [{ from: '2025-12-01', to: '2026-02-28' }, 'Dez de 2025 a fev de 2026'],
    [{ from: '2025-04-01', to: '2026-03-31' }, 'Abr de 2025 a mar de 2026'],
    [{ from: '2026-12-10', to: '2026-12-15' }, '10/12/2026 a 15/12/2026'],
    [{ from: '2026-12-15', to: '2026-12-15' }, '15/12/2026'],
  ])('%o → %s', (p, label) => {
    expect(periodLabel(p)).toBe(label)
  })
})

describe('periodFromParams', () => {
  const from = (q: string) => periodFromParams((k) => new URLSearchParams(q).get(k), '2026-12-15')
  it('atalho, período personalizado (em qualquer ordem) e o mês atual como padrão', () => {
    expect(from('periodo=3m')).toEqual({ preset: '3m', period: { from: '2026-10-01', to: '2026-12-31' } })
    expect(from('periodo=custom&de=2026-01-10&ate=2026-02-05')).toEqual({ preset: 'custom', period: { from: '2026-01-10', to: '2026-02-05' } })
    expect(from('periodo=custom&de=2026-02-05&ate=2026-01-10')).toEqual({ preset: 'custom', period: { from: '2026-01-10', to: '2026-02-05' } })
    expect(from('')).toEqual({ preset: 'month', period: { from: '2026-12-01', to: '2026-12-31' } })
    expect(from('periodo=xyz')).toEqual({ preset: 'month', period: { from: '2026-12-01', to: '2026-12-31' } })
    expect(from('periodo=custom&de=2026-02-31&ate=2026-03-01')).toEqual({ preset: 'month', period: { from: '2026-12-01', to: '2026-12-31' } })
  })
})

describe('monthPeriod', () => {
  it('do dia 1 ao último dia do mês', () => {
    expect(monthPeriod('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(monthPeriod('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })
})
