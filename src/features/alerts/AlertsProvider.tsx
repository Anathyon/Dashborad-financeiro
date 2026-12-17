import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Budget, Investment, Recurring, Transaction, Transfer } from '@/db'
import { useAccounts } from '@/features/accounts/useAccounts'
import { buildLedger } from '@/features/investments/positions'
import { budgetRows } from '@/features/planning/budgets'
import { toBrlTransactions } from '@/features/transactions/currency'
import { monthKey } from '@/features/transactions/summary'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { todayIso } from '@/lib/dates'
import { useCollection } from '@/lib/useCollection'
import { budgetAlerts, darfAlerts, invoiceAlerts, maturityAlerts, recurringAlerts, sortAlerts, type Alert } from './alerts'
import { lastReminder, readDismissed, remindersEnabled, setLastReminder, setRemindersEnabled, writeDismissed } from './prefs'
import { reminderPermission, requestReminderPermission, showReminder, type ReminderPermission } from './reminders'

interface AlertsState {
  /** alertas ainda não dispensados, mais graves primeiro */
  alerts: Alert[]
  /** false enquanto alguma coleção ainda carrega (o contador não pisca vazio) */
  ready: boolean
  dismiss: (id: string) => void
  /** quantos foram dispensados e ainda valem (podem ser trazidos de volta) */
  dismissedCount: number
  restoreDismissed: () => void
  reminders: { enabled: boolean; permission: ReminderPermission; enable: () => Promise<void>; disable: () => void }
}

const AlertsContext = createContext<AlertsState | null>(null)

/** Calcula os alertas uma vez para o app todo (o sino aparece no menu lateral e na barra do celular). */
export function AlertsProvider({ children }: { children: ReactNode }) {
  const uid = useWorkspace().personal.id
  const transactions = useCollection<Transaction>('transactions', 'date')
  const transfers = useCollection<Transfer>('transfers', 'date')
  const budgets = useCollection<Budget>('budgets')
  const recurring = useCollection<Recurring>('recurring')
  const investments = useCollection<Investment>('investments')
  const { accounts, byId, rates, loading: accountsLoading } = useAccounts()
  const [today] = useState(todayIso)

  const ready = ![transactions, transfers, budgets, recurring, investments].some((c) => c.loading) && !accountsLoading

  const all = useMemo(() => {
    if (!ready) return []
    const month = today.slice(0, 7)
    // orçamento em reais, como na visão geral (contas em outra moeda pela cotação de hoje)
    const monthExpenses = toBrlTransactions(transactions.items, accounts, rates).items.filter((t) => t.type === 'expense' && monthKey(t.date) === month)
    const ledger = buildLedger(investments.items)
    return sortAlerts([
      ...budgetAlerts(budgetRows(budgets.items, monthExpenses), month),
      ...invoiceAlerts(accounts, transactions.items, transfers.items, today),
      ...recurringAlerts(recurring.items, (id) => (id && byId.get(id)?.currency) || 'BRL', today),
      ...maturityAlerts(ledger.positions, today),
      ...darfAlerts(ledger.sales, today),
    ])
  }, [ready, today, transactions.items, transfers.items, budgets.items, recurring.items, investments.items, accounts, byId, rates])

  const [dismissed, setDismissed] = useState(() => readDismissed(uid))
  const alerts = useMemo(() => all.filter((a) => !dismissed.has(a.id)), [all, dismissed])
  const dismissedCount = all.length - alerts.length

  const [enabled, setEnabled] = useState(() => remindersEnabled(uid))
  const [permission, setPermission] = useState(reminderPermission)

  // Lembrete do navegador: no máximo um por dia, quando há algo crítico ou de atenção.
  useEffect(() => {
    if (!ready || !enabled || permission !== 'granted' || lastReminder(uid) === today) return
    const urgent = alerts.filter((a) => a.level !== 'info')
    if (urgent.length === 0) return
    setLastReminder(uid, today)
    void showReminder(urgent)
  }, [ready, enabled, permission, alerts, uid, today])

  const value = useMemo<AlertsState>(() => ({
    alerts,
    ready,
    dismissedCount,
    dismiss: (id) => {
      // guarda só o que ainda é alerta: o que se resolveu sai da lista e não ocupa espaço para sempre
      const current = new Set(all.map((a) => a.id))
      const next = new Set([...dismissed].filter((d) => current.has(d)))
      next.add(id)
      writeDismissed(uid, next)
      setDismissed(next)
    },
    restoreDismissed: () => {
      writeDismissed(uid, [])
      setDismissed(new Set())
    },
    reminders: {
      enabled: enabled && permission === 'granted',
      permission,
      enable: async () => {
        const result = await requestReminderPermission()
        setPermission(result)
        const on = result === 'granted'
        setRemindersEnabled(uid, on)
        setEnabled(on)
      },
      disable: () => {
        setRemindersEnabled(uid, false)
        setEnabled(false)
      },
    },
  }), [alerts, all, dismissed, dismissedCount, enabled, permission, ready, uid])
  return <AlertsContext.Provider value={value}>{children}</AlertsContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAlerts() {
  const ctx = useContext(AlertsContext)
  if (!ctx) throw new Error('useAlerts deve ser usado dentro de <AlertsProvider>')
  return ctx
}
