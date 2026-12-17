/**
 * CSV no padrão que o Excel/Planilhas em pt-BR abrem sem ajustes:
 * separador ";", vírgula decimal, quebra de linha CRLF e BOM UTF-8 (para os acentos).
 */
export type CsvCell = string | number

const number = new Intl.NumberFormat('pt-BR', { useGrouping: false, maximumFractionDigits: 8 })
const NEEDS_QUOTES = /[";\r\n]/
// Células que começam assim viram fórmula no Excel/Planilhas ("CSV injection").
const FORMULA_START = /^[=+\-@\t\r]/

export function csvCell(value: CsvCell): string {
  // números nunca são prefixados: "-1500,5" é um valor legítimo, não uma fórmula
  if (typeof value === 'number') return Number.isFinite(value) ? number.format(value) : ''
  const text = FORMULA_START.test(value) ? `'${value}` : value
  return NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function toCsv(rows: CsvCell[][]): string {
  return '﻿' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n') + '\r\n'
}
