import { useMemo, useState } from 'react'
import { MonthNav } from '@/components/ui/MonthNav'
import { ErrorState, PageHeader } from '@/components/ui/primitives'
import { useAccounts } from '@/features/accounts/useAccounts'
import { useCategories } from '@/features/categories/useCategories'
import { toBrlTransactions } from '@/features/transactions/currency'
import { monthKey } from '@/features/transactions/summary'
import type { Budget, Goal, Transaction, Transfer } from '@/db'
import { currentMonth, monthLabel } from '@/lib/month'
import { useCollection } from '@/lib/useCollection'
import { budgetRows, unbudgeted } from './budgets'
import { BudgetsCard } from './BudgetsCard'
import { accountsInBrl } from './accountsBrl'
import { GoalsCard } from './GoalsCard'

export function PlanningPage() {
  const budgets = useCollection<Budget>('budgets')
  const goals = useCollection<Goal>('goals')
  const transactions = useCollection<Transaction>('transactions', 'date')
  const transfers = useCollection<Transfer>('transfers', 'date')
  const { accounts, rates, ratesError } = useAccounts()
  const { custom } = useCategories()
  const [month, setMonth] = useState(() => currentMonth())

  // as despesas do mês entram em reais (contas em dólar/euro pela cotação de hoje)
  const monthExpenses = useMemo(() => {
    const inMonth = transactions.items.filter((t) => t.type === 'expense' && monthKey(t.date) === month)
    return toBrlTransactions(inMonth, accounts, rates)
  }, [transactions.items, month, accounts, rates])
  const rows = useMemo(() => budgetRows(budgets.items, monthExpenses.items), [budgets.items, monthExpenses.items])
  const without = useMemo(() => unbudgeted(budgets.items, monthExpenses.items), [budgets.items, monthExpenses.items])

  // saldo de cada conta em reais: é o progresso das metas ligadas a uma conta
  const accountBrl = useMemo(() => accountsInBrl(accounts, transactions.items, transfers.items, rates), [accounts, transactions.items, transfers.items, rates])

  const error = budgets.error ?? goals.error ?? transactions.error
  const loading = budgets.loading || transactions.loading

  return (
    <section className="space-y-6">
      <PageHeader title="Planejamento" subtitle="Limites de gastos por categoria e metas de patrimônio">
        <MonthNav value={month} onChange={setMonth} />
      </PageHeader>
      {error && <ErrorState error={error} compact />}
      {monthExpenses.excluded > 0 && (
        <ErrorState compact title="Gastos incompletos" hint={`${monthExpenses.excluded} despesa(s) de contas em moeda estrangeira ficaram fora do orçamento porque a cotação está indisponível${ratesError ? '' : ' no momento'}.`} />
      )}
      <BudgetsCard budgets={budgets.items} rows={rows} unbudgeted={without} custom={custom} repo={budgets.repo} loading={loading} monthTitle={monthLabel(month)} />
      <GoalsCard goals={goals.items} repo={goals.repo} accounts={accounts} accountBrl={accountBrl} loading={goals.loading} />
    </section>
  )
}
