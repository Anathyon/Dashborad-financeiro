import type { Account, Recurring, Transaction, Transfer, WatchItem } from '@/db'
import { buildInvoices } from '@/features/accounts/invoices'
import type { Position, Sale } from '@/features/investments/positions'
import { darfs, monthlyTax } from '@/features/investments/tax'
import type { BudgetRow } from '@/features/planning/budgets'
import { isRunning, nextOccurrence } from '@/features/recurring/schedule'
import { addDaysIso, brDate, daysBetween } from '@/lib/dates'
import { formatBRL, formatPct } from '@/lib/format'
import { formatMoney, type Currency } from '@/lib/money'

/**
 * Central de alertas: o que pede atenção agora, calculado só com os dados já gravados (nada de rede).
 * Cada alerta tem um id estável (mesma situação = mesmo id), para poder ser dispensado e não voltar.
 */
export type AlertKind = 'budget' | 'invoice' | 'recurring' | 'maturity' | 'darf' | 'price'
/** critical: já passou do ponto (estourou, venceu) · warning: falta pouco · info: lembrete */
export type AlertLevel = 'critical' | 'warning' | 'info'

export interface Alert {
  id: string
  kind: AlertKind
  level: AlertLevel
  title: string
  detail: string
  /** data que motiva o alerta (vencimento, cobrança), para ordenar */
  date?: string
  /** onde resolver */
  to: string
}

/** Quantos dias antes cada lembrete aparece. */
export const ALERT_WINDOWS = { invoice: 7, recurring: 3, maturity: 30, darf: 15 } as const

export const ALERT_KIND_LABELS: Record<AlertKind, string> = {
  budget: 'Orçamento',
  invoice: 'Fatura',
  recurring: 'Conta recorrente',
  maturity: 'Renda fixa',
  darf: 'Imposto',
  price: 'Preço-alvo',
}

/** "hoje", "amanhã", "em 3 dias" — ou "há 2 dias" para o que já passou. */
export function relativeDay(date: string, today: string): string {
  const d = daysBetween(today, date)
  if (d === 0) return 'hoje'
  if (d === 1) return 'amanhã'
  if (d === -1) return 'ontem'
  return d > 0 ? `em ${d} dias` : `há ${-d} dias`
}

export function budgetAlerts(rows: readonly BudgetRow[], month: string): Alert[] {
  return rows.filter((r) => r.level !== 'ok').map((r) => ({
    id: `budget:${month}:${r.budget.category}`,
    kind: 'budget',
    level: r.level === 'over' ? 'critical' : 'warning',
    title: r.level === 'over' ? `Orçamento de ${r.budget.category} estourado` : `Orçamento de ${r.budget.category} em ${formatPct(r.ratio * 100, 0)}`,
    detail: `${formatBRL(r.spent)} de ${formatBRL(r.budget.limit)} no mês${r.remaining < 0 ? ` (${formatBRL(-r.remaining)} acima)` : ` (restam ${formatBRL(r.remaining)})`}`,
    to: '/planejamento',
  }))
}

/** Faturas fechadas e não quitadas: vencendo nos próximos dias ou já vencidas. */
export function invoiceAlerts(accounts: readonly Account[], transactions: Transaction[], transfers: Transfer[], today: string): Alert[] {
  const out: Alert[] = []
  for (const card of accounts) {
    if (card.kind !== 'credit-card' || card.archived) continue
    for (const inv of buildInvoices(card, transactions, transfers, today).invoices) {
      if (inv.status !== 'closed' || inv.remaining <= 0) continue
      const days = daysBetween(today, inv.due)
      if (days > ALERT_WINDOWS.invoice) continue
      out.push({
        id: `invoice:${card.id}:${inv.key}`,
        kind: 'invoice',
        level: days < 0 ? 'critical' : 'warning',
        title: days < 0 ? `Fatura do ${card.name} vencida` : `Fatura do ${card.name} vence ${relativeDay(inv.due, today)}`,
        detail: `${formatMoney(inv.remaining, card.currency)} a pagar · vencimento ${brDate(inv.due)}`,
        date: inv.due,
        to: '/contas',
      })
    }
  }
  return out
}

/** Despesas recorrentes que serão lançadas nos próximos dias (as de hoje já foram criadas automaticamente). */
export function recurringAlerts(rules: readonly Recurring[], currencyOf: (accountId?: string) => Currency, today: string): Alert[] {
  const out: Alert[] = []
  const from = addDaysIso(today, 1)
  for (const r of rules) {
    if (r.type !== 'expense' || !isRunning(r, from)) continue
    const next = nextOccurrence(r, from)
    if (!next || daysBetween(today, next) > ALERT_WINDOWS.recurring) continue
    out.push({
      id: `recurring:${r.id}:${next}`,
      kind: 'recurring',
      level: 'info',
      title: `${r.description} ${relativeDay(next, today)}`,
      detail: `${formatMoney(r.amount, currencyOf(r.accountId))} · ${brDate(next)}`,
      date: next,
      to: '/recorrentes',
    })
  }
  return out
}

/** Renda fixa vencendo (ou já vencida e ainda na carteira: falta registrar o resgate). */
export function maturityAlerts(positions: readonly Position[], today: string): Alert[] {
  const out: Alert[] = []
  for (const p of positions) {
    const due = p.fixed?.maturityDate
    if (!due || p.quantity <= 0) continue
    const days = daysBetween(today, due)
    if (days > ALERT_WINDOWS.maturity) continue
    out.push({
      id: `maturity:${p.key}:${due}`,
      kind: 'maturity',
      level: days < 0 ? 'warning' : 'info',
      title: days < 0 ? `${p.ticker} venceu em ${brDate(due)}` : `${p.ticker} vence ${relativeDay(due, today)}`,
      detail: days < 0 ? 'Registre o resgate (uma venda) para a carteira e o IR ficarem certos.' : `Vencimento em ${brDate(due)}: planeje o destino do dinheiro.`,
      date: due,
      to: '/investimentos',
    })
  }
  return out
}

/** DARF de vendas com vencimento próximo (o app não sabe se já foi pago: pode ser dispensado). */
export function darfAlerts(sales: readonly Sale[], today: string): Alert[] {
  return darfs(monthlyTax([...sales]))
    .filter((d) => d.payable && daysBetween(today, d.dueDate) >= 0 && daysBetween(today, d.dueDate) <= ALERT_WINDOWS.darf)
    .map((d) => ({
      id: `darf:${d.month}:${d.code}`,
      kind: 'darf',
      level: 'warning',
      title: `DARF ${d.code} vence ${relativeDay(d.dueDate, today)}`,
      detail: `${formatBRL(d.total)} (estimativa) sobre as vendas de ${d.month.slice(5)}/${d.month.slice(0, 4)} · vencimento ${brDate(d.dueDate)}`,
      date: d.dueDate,
      to: '/investimentos?aba=ir',
    }))
}

/**
 * Favoritos que chegaram ao preço-alvo. O id leva o alvo e o sentido: dispensado, o aviso só volta se o alvo mudar.
 * `prices`: cotação atual por código (os sem cotação ficam de fora).
 */
export function priceAlerts(items: readonly WatchItem[], prices: ReadonlyMap<string, number>): Alert[] {
  const out: Alert[] = []
  for (const w of items) {
    const price = prices.get(w.id)
    if (w.target === undefined || !w.direction || price === undefined) continue
    if (w.direction === 'above' ? price < w.target : price > w.target) continue
    out.push({
      id: `price:${w.id}:${w.direction}:${w.target}`,
      kind: 'price',
      level: 'warning',
      title: `${w.id} ${w.direction === 'above' ? 'subiu acima de' : 'caiu abaixo de'} ${formatBRL(w.target)}`,
      detail: `Cotação de ${formatBRL(price)} · seu preço-alvo foi atingido`,
      to: `/ativos/${w.id}`,
    })
  }
  return out
}

const LEVEL_ORDER: Record<AlertLevel, number> = { critical: 0, warning: 1, info: 2 }

/** Mais graves primeiro; no mesmo nível, o que vence antes. */
export function sortAlerts(alerts: Alert[]): Alert[] {
  return [...alerts].sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || (a.date ?? '').localeCompare(b.date ?? '') || a.title.localeCompare(b.title, 'pt-BR'))
}
