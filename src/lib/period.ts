import { getDaysInMonth } from 'date-fns'
import { addDaysIso, addMonthsIso, addYearsIso, brDate, daysBetween, isIsoDateString, yearMonth } from './dates'
import { monthLabel } from './month'

/** Intervalo de datas ISO, com as duas pontas incluídas. */
export interface Period {
  from: string
  to: string
}

export type PeriodPreset = 'month' | 'last-month' | '3m' | '12m' | 'year' | 'last-year' | 'custom'

export const PRESET_LABELS: Record<PeriodPreset, string> = {
  month: 'Este mês',
  'last-month': 'Mês passado',
  '3m': 'Últimos 3 meses',
  '12m': 'Últimos 12 meses',
  year: 'Este ano',
  'last-year': 'Ano passado',
  custom: 'Personalizado',
}

const lastDay = (year: number, month: number) => getDaysInMonth(new Date(year, month - 1, 1))
const iso = (year: number, month: number, day: number) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
/** Primeiro e último dia do mês de `date`, deslocado `shift` meses. */
function monthBounds(date: string, shift = 0): Period {
  const first = addMonthsIso(`${date.slice(0, 7)}-01`, shift)
  const { year, month } = yearMonth(first)
  return { from: first, to: iso(year, month, lastDay(year, month)) }
}

/** O mês inteiro (yyyy-MM) como período. */
export const monthPeriod = (key: string): Period => monthBounds(`${key}-01`)

/** Período de um atalho, contado a partir de `today`. 'custom' devolve o mês atual (ponto de partida). */
export function presetPeriod(preset: PeriodPreset, today: string): Period {
  const year = Number(today.slice(0, 4))
  switch (preset) {
    case 'last-month': return monthBounds(today, -1)
    case '3m': return { from: monthBounds(today, -2).from, to: monthBounds(today).to }
    case '12m': return { from: monthBounds(today, -11).from, to: monthBounds(today).to }
    case 'year': return { from: `${year}-01-01`, to: `${year}-12-31` }
    case 'last-year': return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` }
    default: return monthBounds(today)
  }
}

export const inPeriod = (date: string, p: Period) => date >= p.from && date <= p.to

/** O período começa no dia 1 e termina no último dia de um mês? */
export function isWholeMonths(p: Period): boolean {
  const end = yearMonth(p.to)
  return p.from.endsWith('-01') && Number(p.to.slice(8)) === lastDay(end.year, end.month) && p.from <= p.to
}

/** Meses (yyyy-MM) que o período toca, do mais antigo ao mais recente. */
export function monthsOf(p: Period): string[] {
  const out: string[] = []
  for (let m = `${p.from.slice(0, 7)}-01`; m.slice(0, 7) <= p.to.slice(0, 7) && out.length < 240; m = addMonthsIso(m, 1)) out.push(m.slice(0, 7))
  return out
}

/**
 * O período de mesmo tamanho logo antes. Meses inteiros comparam com meses inteiros (fevereiro × janeiro, não
 * "os 28 dias antes de fevereiro"); um intervalo qualquer compara com o mesmo número de dias.
 */
export function previousPeriod(p: Period): Period {
  if (isWholeMonths(p)) {
    const months = monthsOf(p).length
    return { from: addMonthsIso(p.from, -months), to: monthBounds(p.from, -1).to }
  }
  const days = daysBetween(p.from, p.to) + 1
  return { from: addDaysIso(p.from, -days), to: addDaysIso(p.from, -1) }
}

/** O mesmo período um ano antes (29/02 vira 28/02; meses inteiros continuam inteiros). */
export function sameLastYear(p: Period): Period {
  if (isWholeMonths(p)) return { from: addYearsIso(p.from, -1), to: monthBounds(addYearsIso(p.from, -1), monthsOf(p).length - 1).to }
  return { from: addYearsIso(p.from, -1), to: addYearsIso(p.to, -1) }
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const shortMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
const monthName = (key: string) => shortMonth.format(new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1)).replace('.', '')

/** "Dezembro de 2026", "2026", "Out a dez de 2026", "Dez de 2025 a fev de 2026" ou "01/12/2026 a 15/12/2026". */
export function periodLabel(p: Period): string {
  if (!isWholeMonths(p)) return p.from === p.to ? brDate(p.from) : `${brDate(p.from)} a ${brDate(p.to)}`
  const months = monthsOf(p)
  const first = months[0]!
  const last = months.at(-1)!
  if (months.length === 1) return capitalize(monthLabel(first))
  if (months.length === 12 && first.endsWith('-01')) return first.slice(0, 4)
  return first.slice(0, 4) === last.slice(0, 4)
    ? capitalize(`${monthName(first)} a ${monthName(last)} de ${last.slice(0, 4)}`)
    : capitalize(`${monthName(first)} de ${first.slice(0, 4)} a ${monthName(last)} de ${last.slice(0, 4)}`)
}

export const PERIOD_PRESETS = Object.keys(PRESET_LABELS) as PeriodPreset[]

/**
 * Período guardado na URL (?periodo=3m ou ?periodo=custom&de=2026-01-01&ate=2026-03-31), para o relatório
 * sobreviver a um recarregamento e poder ser favoritado. Sem parâmetro válido, é o mês atual.
 */
export function periodFromParams(get: (key: string) => string | null, today: string): { preset: PeriodPreset; period: Period } {
  const raw = get('periodo')
  const preset = PERIOD_PRESETS.find((p) => p === raw) ?? 'month'
  if (preset !== 'custom') return { preset, period: presetPeriod(preset, today) }
  const from = get('de') ?? ''
  const to = get('ate') ?? ''
  if (!isIsoDateString(from) || !isIsoDateString(to)) return { preset: 'month', period: presetPeriod('month', today) }
  return { preset, period: from <= to ? { from, to } : { from: to, to: from } }
}
