import type { TransactionType } from '@/db'
import { addTags } from '@/features/transactions/tags'
import { roundMoney } from '@/lib/money'
import { normalizeText } from '@/lib/text'
import { cleanDescription, detectDecimal, parseAmount, parseStatementDate, type DecimalMark } from './amounts'
import type { ImportRow, ParseResult } from './types'

/**
 * Divide um CSV em linhas e campos. Campo entre aspas pode ter o delimitador, quebras de linha e aspas
 * duplicadas ("" = "). Linhas vazias são descartadas.
 */
export function splitCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const endRow = () => {
    row.push(field)
    field = ''
    if (row.some((f) => f.trim() !== '')) rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c !== '"') field += c
      else if (text[i + 1] === '"') { field += '"'; i++ }
      else quoted = false
    } else if (c === '"' && field.trim() === '') { quoted = true; field = '' }
    else if (c === delimiter) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      endRow()
    } else field += c
  }
  endRow()
  return rows
}

const DELIMITERS = [';', ',', '\t', '|'] as const

/**
 * Delimitador mais provável: o que divide as primeiras linhas no mesmo número de campos (2 ou mais) mais vezes.
 * Empate: o que gera mais campos (no "01/12;Mercado;-50,00" a vírgula do valor também divide, mas em menos campos).
 */
export function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).filter((l) => l.trim() !== '').slice(0, 30).join('\n')
  let best: { delimiter: string; hits: number; fields: number } = { delimiter: ';', hits: 0, fields: 0 }
  for (const delimiter of DELIMITERS) {
    const counts = new Map<number, number>()
    for (const row of splitCsv(sample, delimiter)) counts.set(row.length, (counts.get(row.length) ?? 0) + 1)
    for (const [fields, hits] of counts) {
      if (fields < 2) continue
      if (hits > best.hits || (hits === best.hits && fields > best.fields)) best = { delimiter, hits, fields }
    }
  }
  return best.delimiter
}

/** Colunas do extrato (índices). A descrição pode juntar duas colunas (ex.: "Histórico" + "Descrição"). */
export interface CsvColumns {
  date: number
  description: number[]
  amount?: number
  credit?: number
  debit?: number
  type?: number
  category?: number
  tags?: number
}

/** "Valor (R$)" → "valor r"; "Data Lançamento" → "data lancamento" */
const headerKey = (h: string) => normalizeText(h).replace(/[^a-z0-9]+/g, ' ').trim()

const DESCRIPTION = /^(descricao|historico|lancamento|title|titulo|detalhes?|description|memo|estabelecimento|complemento|favorecido|beneficiario)\b/
const AMOUNT = /^(valor|amount|quantia|montante)\b/
const CREDIT = /^(credito|creditos|entrada|entradas)( r| rs)?$/
const DEBIT = /^(debito|debitos|saida|saidas)( r| rs)?$/
const TYPE = /^(tipo|tipo (de )?lancamento|tipo (de )?transacao|natureza|d c|c d|dc|cd)$/

/** Procura as colunas pelo cabeçalho; null se faltar data, descrição ou valor. */
export function detectColumns(header: readonly string[]): CsvColumns | null {
  const keys = header.map(headerKey)
  const find = (re: RegExp, skip: (k: string) => boolean = () => false) => {
    const i = keys.findIndex((k) => re.test(k) && !skip(k))
    return i >= 0 ? i : undefined
  }
  // a data do lançamento, não a contábil/do balancete (quando o extrato tem as duas)
  const secondaryDate = (k: string) => /contabil|balancete|vencimento|processamento/.test(k)
  const date = find(/^(data|date|dt)\b/, secondaryDate) ?? find(/^(data|date|dt)\b/)
  const description = keys.flatMap((k, i) => (DESCRIPTION.test(k) ? [i] : [])).slice(0, 2)
  // valor em reais, não a conversão em dólar de uma fatura internacional nem o saldo
  const amount = find(AMOUNT, (k) => /\b(us|usd|dolar|dolares|saldo)\b/.test(k)) ?? find(AMOUNT, (k) => /saldo/.test(k))
  const credit = find(CREDIT)
  const debit = find(DEBIT)
  if (date === undefined || description.length === 0 || (amount === undefined && credit === undefined && debit === undefined)) return null
  return { date, description, amount, credit, debit, type: find(TYPE), category: find(/^categoria$/), tags: find(/^tags?$/) }
}

/**
 * Extrato sem cabeçalho: a coluna que quase sempre é data, a primeira que quase sempre é valor (a seguinte
 * costuma ser o saldo) e, entre as outras, a que mais tem texto.
 */
export function inferColumns(rows: readonly string[][]): CsvColumns | null {
  const sample = rows.slice(0, 30)
  const width = Math.max(0, ...sample.map((r) => r.length))
  const ratio = (c: number, test: (v: string) => boolean) => sample.filter((r) => test(r[c] ?? '')).length / sample.length
  const isDate = (v: string) => parseStatementDate(v) !== null
  const isAmount = (v: string) => parseAmount(v) !== null
  const columns = Array.from({ length: width }, (_, c) => c)
  const date = columns.find((c) => ratio(c, isDate) >= 0.8)
  if (date === undefined) return null
  const amount = columns.find((c) => c !== date && ratio(c, isAmount) >= 0.8)
  if (amount === undefined) return null
  let description: number | undefined
  let bestText = 0.5
  for (const c of columns) {
    if (c === date || c === amount) continue
    const text = ratio(c, (v) => /\p{L}{2}/u.test(v) && !isDate(v) && !isAmount(v))
    if (text >= bestText) { bestText = text; description = c }
  }
  return description === undefined ? null : { date, amount, description: [description] }
}

/** "Receita", "Entrada", "Crédito", "C" → receita; "Despesa", "Saída", "Débito", "D" → despesa. */
function typeOf(raw: string): TransactionType | undefined {
  const v = normalizeText(raw)
  if (/^(receita|entrada|credito|c|cr)$/.test(v)) return 'income'
  if (/^(despesa|saida|debito|d|db)$/.test(v)) return 'expense'
  return undefined
}

/** Linha de saldo (não é lançamento): "SALDO ANTERIOR", "Saldo do dia", "S A L D O". */
const isBalanceLine = (description: string) => /^(saldo|s a l d o)\b/.test(normalizeText(description))

const HEADER_SEARCH = 20

/** Extrato em CSV de qualquer banco: acha o delimitador, a linha de cabeçalho e as colunas sozinho. */
export function parseCsv(text: string): ParseResult {
  let body = text
  let delimiter: string | undefined
  // o Excel às vezes grava "sep=;" na primeira linha
  const sep = /^sep=(.)\r?\n/i.exec(body)
  if (sep) { delimiter = sep[1]; body = body.slice(sep[0].length) }
  delimiter ??= detectDelimiter(body)
  const rows = splitCsv(body, delimiter)

  // alguns bancos põem linhas com dados da conta antes do cabeçalho
  let start = 0
  let columns: CsvColumns | null = null
  for (let i = 0; i < Math.min(rows.length, HEADER_SEARCH) && !columns; i++) {
    columns = detectColumns(rows[i]!)
    start = i + 1
  }
  let signKnown = columns !== null && (columns.type !== undefined || (columns.amount === undefined && columns.credit !== undefined && columns.debit !== undefined))
  if (!columns) {
    columns = inferColumns(rows)
    start = 0
    signKnown = false
  }
  if (!columns) {
    return { ok: false, error: 'Não encontramos as colunas de data, descrição e valor. Confira se é o extrato exportado pelo banco em CSV.' }
  }

  const data = rows.slice(start)
  let cols = columns
  // A coluna "Tipo" só decide o sinal se o app entende os valores dela: "Compra à vista" ou "Parcela 1/3" não dizem
  // se é receita ou despesa. Entendendo menos de 80% das linhas, a coluna é ignorada e o sinal vem do valor.
  const typeCol = cols.type
  if (typeCol !== undefined) {
    const values = data.map((r) => (r[typeCol] ?? '').trim()).filter(Boolean)
    const known = values.filter((v) => typeOf(v) !== undefined).length
    if (known === 0 || known < values.length * 0.8) {
      cols = { ...cols, type: undefined }
      signKnown = cols.amount === undefined && cols.credit !== undefined && cols.debit !== undefined
    }
  }
  const decimalOf = (c: number | undefined): DecimalMark => (c === undefined ? ',' : detectDecimal(data.map((r) => r[c] ?? '')))
  const decimals = { amount: decimalOf(cols.amount), credit: decimalOf(cols.credit), debit: decimalOf(cols.debit) }
  const out: ImportRow[] = []
  let skipped = 0
  for (const r of data) {
    const cell = (c: number | undefined) => (c === undefined ? '' : (r[c] ?? '').trim())
    const description = cleanDescription(cols.description.map(cell).filter(Boolean).join(' - '))
    if (isBalanceLine(description)) continue
    const date = parseStatementDate(cell(cols.date))
    let amount: number | null
    if (cols.amount !== undefined) amount = parseAmount(cell(cols.amount), decimals.amount)
    else {
      const credit = parseAmount(cell(cols.credit), decimals.credit)
      const debit = parseAmount(cell(cols.debit), decimals.debit)
      amount = credit === null && debit === null ? null : Math.abs(credit ?? 0) - Math.abs(debit ?? 0)
    }
    const type = cols.type === undefined ? undefined : typeOf(cell(cols.type))
    if (amount !== null && type) amount = type === 'income' ? Math.abs(amount) : -Math.abs(amount)
    if (!date || amount === null || amount === 0) {
      // linha sem data nem valor é estrutura do arquivo (rodapé, total, separador), não um lançamento perdido
      if (date || amount !== null) skipped++
      continue
    }
    const category = cell(cols.category)
    const tags = cols.tags === undefined ? [] : addTags([], cell(cols.tags))
    out.push({
      date,
      amount: roundMoney(amount),
      description: description || 'Lançamento importado',
      ...(category && category.length <= 40 ? { category } : {}),
      ...(tags.length > 0 ? { tags } : {}),
    })
  }
  return { ok: true, format: 'csv', rows: out, skipped, signKnown }
}
