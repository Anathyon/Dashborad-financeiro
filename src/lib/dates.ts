import { addDays, addMonths, addYears, differenceInCalendarDays, format, getDaysInMonth, parseISO } from 'date-fns'

/**
 * Datas do app são sempre texto ISO "yyyy-MM-dd" (sem hora, sem fuso): é o que o Firestore guarda e o que
 * permite comparar datas como texto. Estes helpers fazem a conta no calendário local e devolvem ISO de novo.
 */
export const toIso = (d: Date) => format(d, 'yyyy-MM-dd')
export const todayIso = (now = new Date()) => toIso(now)

/** "2026-12-03" → "03/12/2026" */
export const brDate = (iso: string) => iso.split('-').reverse().join('/')

/** Quando um dado foi salvo (milissegundos): "hoje às 16:30", "ontem às 09:05" ou "em 15/12 às 16:30". */
export function savedAtLabel(ms: number, now = new Date()): string {
  const d = new Date(ms)
  const time = format(d, 'HH:mm')
  const day = toIso(d)
  const today = toIso(now)
  if (day === today) return `hoje às ${time}`
  if (day === toIso(addDays(now, -1))) return `ontem às ${time}`
  return `em ${format(d, 'dd/MM')} às ${time}`
}

export const addDaysIso = (iso: string, n: number) => toIso(addDays(parseISO(iso), n))
/** Soma meses sem estourar o fim do mês: 31/01 + 1 mês = 28/02 (ou 29/02 em ano bissexto). */
export const addMonthsIso = (iso: string, n: number) => toIso(addMonths(parseISO(iso), n))
export const addYearsIso = (iso: string, n: number) => toIso(addYears(parseISO(iso), n))

/** Dia `day` do mês (1–12) de `year`, limitado ao último dia do mês: dia 31 em fevereiro vira 28/29. */
export const clampDate = (year: number, month: number, day: number) =>
  toIso(new Date(year, month - 1, Math.min(day, getDaysInMonth(new Date(year, month - 1, 1)))))

/** Dias corridos de `from` até `to` (negativo quando `to` é anterior). */
export const daysBetween = (from: string, to: string) => differenceInCalendarDays(parseISO(to), parseISO(from))

/** Ano e mês (1–12) de uma data ISO. */
export const yearMonth = (iso: string) => ({ year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) })

export const isIsoDateString = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(parseISO(v).getTime())
