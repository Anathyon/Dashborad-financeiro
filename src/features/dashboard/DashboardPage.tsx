import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { RankedBars } from '@/components/ui/RankedBars'
import { Card, ErrorState, PageHeader, Skeleton, StatCard, type Delta } from '@/components/ui/primitives'
import type { Budget, Goal, Investment, Transaction, Transfer, WatchItem } from '@/db'
import { useAccounts } from '@/features/accounts/useAccounts'
import { accountsInBrl } from '@/features/planning/accountsBrl'
import { budgetRows } from '@/features/planning/budgets'
import { BudgetSummaryCard, GoalSummaryCard } from '@/features/planning/PlanningSummary'
import { toBrlTransactions } from '@/features/transactions/currency'
import { expensesByCategory, monthKey, monthlySeries, totals } from '@/features/transactions/summary'
import { cn } from '@/lib/cn'
import { formatBRL, formatPct } from '@/lib/format'
import { formatMoney } from '@/lib/money'
import { currentMonth } from '@/lib/month'
import { useCollection } from '@/lib/useCollection'
import { useNowOfDay, useToday } from '@/lib/useToday'
import { CashflowChart } from './CashflowChart'
import { DashboardHero } from './DashboardHero'
import { FirstSteps } from './FirstSteps'
import { TickerTape } from './TickerTape'

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/**
 * Variação contra o mês anterior. Sem dados nos dois meses não há o que comparar (nada é exibido);
 * sem base no mês anterior a variação em % não existe (pct: null).
 */
function deltaVsPrevious(current: number, previous: number, upIsGood: boolean): Delta | undefined {
  if (current === 0 && previous === 0) return undefined
  return { pct: previous > 0 ? ((current - previous) / previous) * 100 : null, upIsGood, versus: 'vs mês anterior' }
}

const brDate = (iso: string) => iso.split('-').reverse().join('/')

export function DashboardPage() {
  const { items, loading, error } = useCollection<Transaction>('transactions', 'date')
  const budgets = useCollection<Budget>('budgets')
  const goals = useCollection<Goal>('goals')
  const transfers = useCollection<Transfer>('transfers', 'date')
  // os primeiros passos olham também a carteira e os favoritos (o mesmo listener da central de alertas é reaproveitado)
  const investments = useCollection<Investment>('investments')
  const watchlist = useCollection<WatchItem>('watchlist')
  const { accounts, byId, rates, ratesError, loading: accountsLoading } = useAccounts()
  // o mês atual e a saudação acompanham a virada do dia com o app aberto
  const today = useToday()
  const now = useNowOfDay()
  // todos os totais e gráficos são em reais: lançamentos de contas em dólar/euro entram pela cotação de hoje
  const brl = useMemo(() => toBrlTransactions(items, accounts, rates), [items, accounts, rates])
  const monthItems = useMemo(() => brl.items.filter((t) => monthKey(t.date) === currentMonth(now)), [brl.items, now])
  const sum = totals(monthItems)
  const series = monthlySeries(brl.items, 6, now).map((m) => ({ ...m, label: MONTHS[Number(m.key.slice(5)) - 1] ?? m.key }))
  const byCategory = expensesByCategory(monthItems)
  const expenseTotal = byCategory.reduce((s, c) => s + c.value, 0)
  // já vêm ordenados do mais recente para o mais antigo; parcelas e lançamentos futuros não são "últimos"
  const recent = useMemo(() => items.filter((t) => t.date <= today).slice(0, 5), [items, today])
  const budgetStatus = useMemo(() => budgetRows(budgets.items, monthItems.filter((t) => t.type === 'expense')), [budgets.items, monthItems])
  const accountBrl = useMemo(() => accountsInBrl(accounts, items, transfers.items, rates), [accounts, items, transfers.items, rates])

  const [previous, thisMonth] = [series.at(-2)!, series.at(-1)!]
  const loadingSteps = [loading, accountsLoading, budgets.loading, goals.loading, investments.loading, watchlist.loading].some(Boolean)
  const active = accounts.filter((a) => !a.archived)
  // sem a cotação de uma conta em moeda estrangeira o total sairia menor do que é: nesse caso ele não aparece
  const accountsTotal = active.length > 0 && active.every((a) => accountBrl.has(a.id))
    ? active.reduce((total, a) => total + accountBrl.get(a.id)!, 0)
    : undefined

  return (
    <section className="stagger space-y-6">
      <PageHeader title="Visão geral" subtitle="Resumo do mês atual e do mercado" />
      <TickerTape />
      <DashboardHero now={now} sum={sum} hasMonthItems={monthItems.length > 0} hasAnyItems={items.length > 0} accountsTotal={accountsTotal} loading={loading} />
      {error && <ErrorState error={error} compact />}
      {brl.excluded > 0 && (
        <ErrorState compact title="Totais incompletos" hint={`${brl.excluded} lançamento(s) de contas em moeda estrangeira ficaram fora dos totais porque a cotação está indisponível${ratesError ? '' : ' no momento'}.`} />
      )}

      {!error && !loadingSteps && (
        <FirstSteps state={{
          transactions: items.length > 0,
          accounts: accounts.length > 0,
          planning: budgets.items.length > 0 || goals.items.length > 0,
          investing: investments.items.length > 0 || watchlist.items.length > 0,
        }} />
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Saldo do mês" value={formatBRL(sum.balance)} tone={sum.balance >= 0 ? 'good' : 'bad'} loading={loading} />
        <StatCard label="Receitas" value={formatBRL(sum.income)} tone="good" loading={loading} delta={deltaVsPrevious(thisMonth.income, previous.income, true)} />
        <StatCard label="Despesas" value={formatBRL(sum.expense)} tone="bad" loading={loading} delta={deltaVsPrevious(thisMonth.expense, previous.expense, false)} />
        <StatCard label="Taxa de poupança" value={sum.income > 0 ? formatPct(sum.savingsRate, 1) : '—'} hint="% da receita que sobrou" loading={loading} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card title="Receitas × despesas (6 meses)" className="lg:col-span-3">
          {loading ? <Skeleton className="h-[260px]" /> : <CashflowChart data={series} />}
        </Card>
        <Card title="Despesas por categoria" className="lg:col-span-2">
          {loading ? <Skeleton className="h-[260px]" /> : byCategory.length === 0 ? <p className="text-sm text-slate-500">Sem despesas neste mês.</p> : (
            <RankedBars
              rows={byCategory.map((c) => ({ key: c.category, label: c.category, value: c.value, note: formatPct((c.value / expenseTotal) * 100, 0) }))}
              format={formatBRL}
            />
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BudgetSummaryCard rows={budgetStatus} hasExpenses={expenseTotal > 0} loading={loading || budgets.loading} />
        <GoalSummaryCard goals={goals.items} accountBrl={accountBrl} />
      </div>

      {recent.length > 0 && (
        <Card title="Últimas transações" action={<Link to="/transacoes" className="text-sm font-medium text-brand-700 hover:underline">Ver todas</Link>}>
          <ul className="divide-y divide-slate-100">
            {recent.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="line-clamp-2 break-words text-sm font-medium">{t.description}</p>
                  <p className="text-xs text-slate-500">{t.category} · {brDate(t.date)}</p>
                </div>
                <span className={cn('shrink-0 text-sm font-semibold tabular-nums', t.type === 'income' ? 'text-emerald-700' : 'text-red-600')}>
                  {t.type === 'income' ? '+' : '−'} {formatMoney(t.amount, (t.accountId && byId.get(t.accountId)?.currency) || 'BRL')}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  )
}
