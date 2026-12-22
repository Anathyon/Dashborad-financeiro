import { isIsoDateString } from '@/lib/dates'
import { roundMoney } from '@/lib/money'
import { MAX_AMOUNT } from '@/features/transactions/schema'

export type DecimalMark = ',' | '.'

/**
 * Valor de extrato em qualquer formato comum: "1.234,56", "-1.234,56", "1,234.56", "R$ 1.234,56", "(50,00)",
 * "50,00 D" (débito), "50,00 C" (crédito), "50,00-", "1234.5". Devolve reais com sinal, ou null se não for um
 * valor. `decimal` diz qual é o separador decimal quando ele já é conhecido (o arquivo inteiro usa o mesmo);
 * sem ele, o último separador com 1 ou 2 dígitos depois é o decimal.
 */
export function parseAmount(raw: string, decimal?: DecimalMark): number | null {
  let s = raw.replace(/[−‒–—]/g, '-').replace(/\s+/g, '').replace(/R\$|US\$|U\$|€|BRL|USD|EUR/gi, '')
  let sign = 1
  // "D" (débito) ou "C" (crédito) no fim decide o sinal sozinho: "-10,00 D" continua sendo uma saída
  let suffix = 0
  if (/[dD]$/.test(s)) { suffix = -1; s = s.slice(0, -1) } else if (/[cC]$/.test(s)) { suffix = 1; s = s.slice(0, -1) }
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1) }
  if (s.startsWith('-')) { sign = -sign; s = s.slice(1) } else if (s.startsWith('+')) s = s.slice(1)
  if (s.endsWith('-')) { sign = -sign; s = s.slice(0, -1) }
  if (suffix !== 0) sign = suffix
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null
  const mark = decimal ?? guessDecimal(s)
  const normalized = mark === ',' ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  if ((normalized.match(/\./g) ?? []).length > 1) return null
  const n = Number(normalized)
  if (!Number.isFinite(n) || n > MAX_AMOUNT) return null
  return roundMoney(sign * n)
}

/** Separador decimal de um valor isolado: o último separador, se tiver 1 ou 2 dígitos depois; senão é milhar. */
function guessDecimal(s: string): DecimalMark {
  const last = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'))
  if (last < 0) return ','
  const mark = s[last] as DecimalMark
  const digitsAfter = s.length - last - 1
  if (digitsAfter >= 1 && digitsAfter <= 2) return mark
  // "1.234" ou "1,234": três dígitos depois do separador = separador de milhar
  return mark === ',' ? '.' : ','
}

/** Separador decimal de uma coluna inteira: o que aparece com 1 ou 2 dígitos no fim na maioria dos valores. */
export function detectDecimal(values: readonly string[]): DecimalMark {
  let comma = 0
  let dot = 0
  for (const v of values) {
    if (/,\d{1,2}(?!\d)\s*[a-zA-Z)-]*\s*$/.test(v)) comma++
    else if (/\.\d{1,2}(?!\d)\s*[a-zA-Z)-]*\s*$/.test(v)) dot++
  }
  return dot > comma ? '.' : ','
}

/**
 * Data de extrato: "31/12/2026", "31/12/26", "31-12-2026", "31.12.2026", "2026-12-31", "2026/12/31",
 * "20261231" (com ou sem hora depois). Dia antes do mês, como nos bancos brasileiros.
 */
export function parseStatementDate(raw: string): string | null {
  const s = raw.trim()
  let y: number, m: number, d: number
  let match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?!\d)/.exec(s)
  if (match) {
    d = Number(match[1]); m = Number(match[2]); y = Number(match[3])
    if (match[3]!.length === 2) y += y >= 70 ? 1900 : 2000
  } else if ((match = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/.exec(s))) {
    y = Number(match[1]); m = Number(match[2]); d = Number(match[3])
  } else if ((match = /^(\d{4})(\d{2})(\d{2})/.exec(s))) {
    y = Number(match[1]); m = Number(match[2]); d = Number(match[3])
  } else return null
  const iso = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  // isIsoDateString também recusa dias que não existem (31/02)
  return isIsoDateString(iso) ? iso : null
}

/** Descrição limpa: espaços repetidos viram um, e o texto cabe no limite do lançamento (120). */
export const cleanDescription = (raw: string, max = 120) => raw.replace(/\s+/g, ' ').trim().slice(0, max).trim()
