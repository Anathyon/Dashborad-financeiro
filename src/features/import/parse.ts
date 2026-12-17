import { parseCsv } from './csv'
import { looksLikeOfx, parseOfx } from './ofx'
import type { ParseResult } from './types'

/** Arquivos maiores que isso não são extratos (e travariam a leitura no celular). */
export const MAX_FILE_BYTES = 5 * 1024 * 1024
/** Lançamentos por importação: um ano de extrato bem movimentado cabe; mais que isso, divida o período. */
export const MAX_ROWS = 3000

/** Lê o texto de um extrato OFX ou CSV. */
export function parseStatement(text: string): ParseResult {
  if (/^\s*%PDF/.test(text)) return { ok: false, error: 'Este arquivo é um PDF. Exporte o extrato do banco em OFX ou CSV.' }
  const parsed = looksLikeOfx(text) ? { ok: true as const, ...parseOfx(text) } : parseCsv(text)
  if (!parsed.ok) return parsed
  if (parsed.rows.length === 0) return { ok: false, error: 'Nenhum lançamento encontrado no arquivo.' }
  if (parsed.rows.length > MAX_ROWS) {
    return { ok: false, error: `O arquivo tem ${parsed.rows.length.toLocaleString('pt-BR')} lançamentos; o limite é ${MAX_ROWS.toLocaleString('pt-BR')} por vez. Exporte um período menor.` }
  }
  return parsed
}
