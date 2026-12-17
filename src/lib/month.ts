import { addMonths, format, parse } from 'date-fns'
import { ptBR } from 'date-fns/locale'

/** Mês no formato yyyy-MM (o mesmo prefixo das datas ISO guardadas no banco). */
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

const REF = new Date(2000, 0, 1)
const toDate = (key: string) => parse(key, 'yyyy-MM', REF)

export const currentMonth = (now = new Date()) => format(now, 'yyyy-MM')
export const shiftMonth = (key: string, delta: number) => format(addMonths(toDate(key), delta), 'yyyy-MM')
/** "dezembro de 2026" */
export const monthLabel = (key: string) => format(toDate(key), "MMMM 'de' yyyy", { locale: ptBR })
