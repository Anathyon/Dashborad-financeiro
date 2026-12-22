import type { ImportRule, Transaction, TransactionType } from '@/db'
import { daysBetween } from '@/lib/dates'
import { roundMoney, toCents } from '@/lib/money'
import { comparable, looksLikeCardPayment, suggestCategory, type CategorySource, type History } from './categorize'
import { fnv1a64 } from './hash'
import type { ImportRow } from './types'

/**
 * new: lançamento novo · imported: já foi importado antes (mesmo id) · duplicate: parece um lançamento que já
 * existe (feito à mão, por uma recorrência ou por outra importação) · card-payment: pagamento de fatura, que é transferência, não gasto.
 */
export type RowStatus = 'new' | 'imported' | 'duplicate' | 'card-payment'

export interface PreviewRow {
  /** id do documento: o mesmo lançamento do mesmo extrato sempre gera o mesmo id (reimportar não duplica) */
  id: string
  date: string
  description: string
  /** em reais, sempre positivo */
  amount: number
  type: TransactionType
  category: string
  source: CategorySource
  tags?: string[]
  status: RowStatus
  /** lançamento existente que parece ser este (status duplicate) */
  similar?: Pick<Transaction, 'description' | 'date'>
}

export const IMPORT_PREFIX = 'imp_'

/** Id do documento de uma linha importada: depende da conta e do lançamento, nunca do momento da importação. */
export const importDocId = (accountId: string | undefined, importKey: string) => `${IMPORT_PREFIX}${fnv1a64(`${accountId ?? ''}|${importKey}`)}`

/** O banco pode lançar um ou dois dias depois da data em que a compra foi anotada à mão. */
export const DUPLICATE_WINDOW_DAYS = 2
/**
 * Lançamento de outra importação (id diferente: outro formato do extrato, como OFX e depois CSV, ou o banco mudou o
 * texto) só conta como repetido na mesma data: extratos trazem muitos valores iguais em dias seguidos (o café de todo dia).
 */
export const IMPORTED_DUPLICATE_WINDOW_DAYS = 0

export interface PreviewOptions {
  accountId?: string
  /** troca entradas por saídas: faturas de cartão em CSV costumam trazer as compras como valores positivos */
  invert: boolean
  transactions: readonly Transaction[]
  rules: readonly ImportRule[]
  history: History
  /** a categoria existe para esse tipo de lançamento? */
  valid: (category: string, type: TransactionType) => boolean
}

/** Transforma as linhas do extrato nas linhas da prévia: id estável, tipo, categoria sugerida e situação. */
export function buildPreview(rows: readonly ImportRow[], opts: PreviewOptions): PreviewRow[] {
  const existing = new Set(opts.transactions.map((t) => t.id))

  // lançamentos da mesma conta (ou sem conta), agrupados por tipo e valor
  const candidates = new Map<string, Transaction[]>()
  for (const t of opts.transactions) {
    if (t.accountId !== undefined && t.accountId !== opts.accountId) continue
    const k = `${t.type}|${toCents(t.amount)}`
    const list = candidates.get(k)
    if (list) list.push(t)
    else candidates.set(k, [t])
  }
  const used = new Set<string>()

  const occurrences = new Map<string, number>()
  const ordered = rows.map((row, index) => ({ row, index })).sort((a, b) => a.row.date.localeCompare(b.row.date) || a.index - b.index)
  const withIds = ordered.map(({ row }) => {
    // a chave usa o valor como está no arquivo (antes de inverter): trocar a opção de sinal não muda os ids
    const cents = toCents(row.amount)
    const base = row.fitId ? `fit|${row.fitId}|${row.date}|${cents}` : `${row.date}|${cents}|${comparable(row.description)}`
    // linhas idênticas no mesmo arquivo (dois cafés iguais no mesmo dia) são lançamentos diferentes
    const n = occurrences.get(base) ?? 0
    occurrences.set(base, n + 1)
    return { row, id: importDocId(opts.accountId, `${base}|${n}`) }
  })
  // o que esta importação já reconhece pelo id não serve de "parecido" para outra linha
  for (const { id } of withIds) if (existing.has(id)) used.add(id)

  return withIds.map(({ row, id }) => {
    const signed = opts.invert ? -row.amount : row.amount
    const type: TransactionType = signed < 0 ? 'expense' : 'income'
    const amount = roundMoney(Math.abs(signed))
    const { category, source } = suggestCategory(row, type, { rules: opts.rules, history: opts.history, valid: (c) => opts.valid(c, type) })

    let status: RowStatus = 'new'
    let similar: PreviewRow['similar']
    if (existing.has(id)) status = 'imported'
    else if (looksLikeCardPayment(row.description)) status = 'card-payment'
    else {
      let best: Transaction | undefined
      for (const t of candidates.get(`${type}|${toCents(amount)}`) ?? []) {
        const gap = Math.abs(daysBetween(t.date, row.date))
        const window = t.id.startsWith(IMPORT_PREFIX) ? IMPORTED_DUPLICATE_WINDOW_DAYS : DUPLICATE_WINDOW_DAYS
        if (used.has(t.id) || gap > window) continue
        if (!best || gap < Math.abs(daysBetween(best.date, row.date))) best = t
      }
      if (best) {
        used.add(best.id)
        status = 'duplicate'
        similar = { description: best.description, date: best.date }
      }
    }
    return { id, date: row.date, description: row.description, amount, type, category, source, ...(row.tags ? { tags: row.tags } : {}), status, ...(similar ? { similar } : {}) }
  })
}

/** Só os novos vêm marcados: o que já foi importado, o que parece repetido e o pagamento de fatura ficam de fora. */
export const selectedByDefault = (row: PreviewRow) => row.status === 'new'

/** Documentos a gravar para as linhas escolhidas. */
export function toTransactions(rows: readonly PreviewRow[], accountId: string | undefined) {
  return rows.map((r) => ({
    id: r.id,
    data: {
      type: r.type,
      description: r.description,
      amount: r.amount,
      category: r.category,
      date: r.date,
      ...(accountId ? { accountId } : {}),
      ...(r.tags && r.tags.length > 0 ? { tags: r.tags } : {}),
    },
  }))
}
