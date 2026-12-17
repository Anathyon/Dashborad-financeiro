import type { Account, Transaction, Transfer } from '@/db'
import { addDaysIso, clampDate, todayIso } from '@/lib/dates'
import { fromCents, toCents } from '@/lib/money'

/** Fatura de cartão. A chave é o mês em que ela FECHA ("2026-12" = a que fecha em dezembro). */
export interface Invoice {
  key: string
  /** primeiro e último dia de compras que entram nesta fatura */
  start: string
  closing: string
  due: string
  /** compras − estornos, nunca negativo */
  total: number
  paid: number
  remaining: number
  /** open: ainda recebendo compras · closed: fechada, aguardando pagamento · paid: quitada · future: ainda não começou */
  status: 'open' | 'closed' | 'paid' | 'future'
}

const monthKeyOf = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`
const shift = (year: number, month: number, delta: number) => {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

/** Fatura em que cai uma compra feita na data `date`: até o dia de fechamento (inclusive) vale a do mês, depois a do seguinte. */
export function invoiceKeyFor(date: string, closingDay: number): string {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const closing = clampDate(year, month, closingDay)
  if (date <= closing) return monthKeyOf(year, month)
  const next = shift(year, month, 1)
  return monthKeyOf(next.year, next.month)
}

/** Datas da fatura `key`: começa no dia seguinte ao fechamento anterior e vence no dia do vencimento seguinte ao fechamento. */
export function invoiceDates(key: string, closingDay: number, dueDay: number) {
  const year = Number(key.slice(0, 4))
  const month = Number(key.slice(5, 7))
  const closing = clampDate(year, month, closingDay)
  const prev = shift(year, month, -1)
  const start = addDaysIso(clampDate(prev.year, prev.month, closingDay), 1)
  // vencimento antes do fechamento no calendário (fecha dia 25, vence dia 5) cai no mês seguinte
  const dueMonth = dueDay > closingDay ? { year, month } : shift(year, month, 1)
  return { start, closing, due: clampDate(dueMonth.year, dueMonth.month, dueDay) }
}

/**
 * Faturas de um cartão, da mais antiga à mais recente, mais a que está aberta hoje (mesmo sem compras).
 * Os pagamentos (transferências para o cartão) quitam primeiro a dívida anterior ao app (saldo inicial negativo)
 * e depois as faturas, da mais antiga à mais nova.
 */
export function buildInvoices(card: Account, transactions: Transaction[], transfers: Transfer[], today = todayIso()) {
  const { closingDay, dueDay } = card
  if (card.kind !== 'credit-card' || closingDay === undefined || dueDay === undefined) return { invoices: [] as Invoice[], previousDebt: 0 }

  const totals = new Map<string, number>() // centavos por fatura
  for (const t of transactions) {
    if (t.accountId !== card.id) continue
    const key = invoiceKeyFor(t.date, closingDay)
    totals.set(key, (totals.get(key) ?? 0) + (t.type === 'expense' ? toCents(t.amount) : -toCents(t.amount)))
  }
  const currentKey = invoiceKeyFor(today, closingDay)
  if (!totals.has(currentKey)) totals.set(currentKey, 0)

  let payments = 0
  for (const tr of transfers) if (tr.toAccountId === card.id) payments += toCents(tr.toAmount ?? tr.amount)

  const previousDebtCents = Math.max(0, -toCents(card.initialBalance))
  const appliedToPrevious = Math.min(payments, previousDebtCents)
  let left = payments - appliedToPrevious

  const invoices = [...totals.keys()].sort().map((key): Invoice => {
    const dates = invoiceDates(key, closingDay, dueDay)
    const total = Math.max(0, totals.get(key) ?? 0)
    const paid = Math.min(total, left)
    left -= paid
    const status: Invoice['status'] = today < dates.start ? 'future' : today <= dates.closing ? 'open' : paid >= total ? 'paid' : 'closed'
    return { key, ...dates, total: fromCents(total), paid: fromCents(paid), remaining: fromCents(total - paid), status }
  })
  return { invoices, previousDebt: fromCents(previousDebtCents - appliedToPrevious) }
}

/** O que falta pagar das faturas já fechadas (mais a dívida anterior). */
export function amountDue(result: ReturnType<typeof buildInvoices>): number {
  const closed = result.invoices.filter((i) => i.status === 'closed').reduce((s, i) => s + toCents(i.remaining), 0)
  return fromCents(closed + toCents(result.previousDebt))
}
