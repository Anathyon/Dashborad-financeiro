import { useMemo, useState } from 'react'
import { ErrorState, PageHeader, StatCard } from '@/components/ui/primitives'
import type { Account, Transaction, Transfer } from '@/db'
import { formatMoney } from '@/lib/money'
import { useCollection } from '@/lib/useCollection'
import { todayIso } from '@/lib/dates'
import { AccountFormCard } from './AccountFormCard'
import { AccountList } from './AccountList'
import { accountBalances, activeAccounts, netWorth } from './balances'
import { amountDue, buildInvoices } from './invoices'
import { OrphanTransactionsCard } from './OrphanTransactionsCard'
import { TransferCard, type TransferPrefill } from './TransferCard'
import { useAccounts } from './useAccounts'
import { scrollBehavior } from '@/lib/motion'

export function AccountsPage() {
  const { accounts, byId, loading: loadingAccounts, error: accountsError, repo, rates, ratesError, refetchRates, hasForeign } = useAccounts()
  const transactions = useCollection<Transaction>('transactions', 'date')
  const transfers = useCollection<Transfer>('transfers', 'date')
  const loading = loadingAccounts || transactions.loading || transfers.loading
  const error = accountsError ?? transactions.error ?? transfers.error

  const [editing, setEditing] = useState<Account | null>(null)
  const [formKey, setFormKey] = useState(0)
  const [prefill, setPrefill] = useState<TransferPrefill | null>(null)
  const [transferKey, setTransferKey] = useState(0)

  const today = todayIso()
  const balances = useMemo(() => accountBalances(accounts, transactions.items, transfers.items, today), [accounts, transactions.items, transfers.items, today])
  const worth = useMemo(() => netWorth(accounts, balances, rates), [accounts, balances, rates])
  const cards = useMemo(() => new Map(accounts
    .filter((a) => a.kind === 'credit-card')
    .map((a) => [a.id, buildInvoices(a, transactions.items, transfers.items, today)])), [accounts, transactions.items, transfers.items, today])
  const dueTotal = useMemo(() => [...cards.entries()]
    .filter(([id]) => !byId.get(id)?.archived)
    .reduce((s, [, result]) => s + Math.round(amountDue(result) * 100), 0) / 100, [cards, byId])

  const startEdit = (a: Account) => { setEditing(a); setFormKey((k) => k + 1); window.scrollTo({ top: 0, behavior: scrollBehavior() }) }
  const payInvoice = (card: Account) => {
    const from = activeAccounts(accounts).find((a) => a.kind !== 'credit-card' && a.currency === card.currency)
    setPrefill({ fromAccountId: from?.id ?? '', toAccountId: card.id, amount: amountDue(cards.get(card.id) ?? { invoices: [], previousDebt: 0 }), description: `Fatura ${card.name}` })
    setTransferKey((k) => k + 1)
  }

  return (
    <section className="space-y-6">
      <PageHeader title="Contas" subtitle="Saldos, cartões de crédito e transferências entre contas" />
      {error && <ErrorState error={error} compact />}
      {hasForeign && ratesError && (
        <ErrorState compact title="Cotação das moedas indisponível" hint="Contas em dólar ou euro ficam fora do patrimônio até a cotação voltar." onRetry={() => void refetchRates()} />
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard label="Patrimônio em contas" value={formatMoney(worth.total)} tone={worth.total >= 0 ? 'neutral' : 'bad'} loading={loading}
          hint={worth.incomplete ? 'Sem a cotação de uma moeda: total incompleto' : 'Saldos somados, em reais'} />
        <StatCard label="Dívida em cartões e saldos negativos" value={formatMoney(worth.debts)} tone={worth.debts > 0 ? 'bad' : 'neutral'} loading={loading} />
        <div className="col-span-2 lg:col-span-1">
          <StatCard label="Faturas fechadas a pagar" value={formatMoney(dueTotal)} tone={dueTotal > 0 ? 'bad' : 'neutral'} loading={loading} />
        </div>
      </div>

      <AccountFormCard key={`${editing?.id ?? 'new'}-${formKey}`} repo={repo} editing={editing} autoFocus={editing !== null || formKey > 0}
        onDone={() => { setEditing(null); setFormKey((k) => k + 1) }} />

      <AccountList
        accounts={accounts} balances={balances} cards={cards} rates={rates} loading={loading}
        onEdit={startEdit} onPay={payInvoice}
        onToggleArchive={(a) => void repo.update(a.id, { archived: a.archived ? undefined : true })}
        onDelete={(a) => { if (confirm(`Excluir a conta "${a.name}"? Os lançamentos continuam no histórico, mas ficam sem conta.`)) void repo.remove(a.id) }}
      />

      <TransferCard key={transferKey} accounts={accounts} byId={byId} transfers={transfers.items} prefill={prefill} />
      <OrphanTransactionsCard accounts={accounts} transactions={transactions.items} repo={transactions.repo} />
    </section>
  )
}
