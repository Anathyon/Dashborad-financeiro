import { format } from 'date-fns'
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, ErrorState, PageHeader, StatCard } from '@/components/ui/primitives'
import type { Transaction } from '@/db'
import { MarketWidget } from '@/features/market/MarketWidget'
import { expensesByCategory, monthKey, monthlySeries, totals } from '@/features/transactions/summary'
import { formatBRL, formatPct } from '@/lib/format'
import { useUserCollection } from '@/lib/useUserCollection'

const COLORS = ['#059669', '#0ea5e9', '#f59e0b', '#8b5cf6', '#ef4444', '#14b8a6', '#ec4899', '#64748b']
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function DashboardPage() {
  const { items, loading, error } = useUserCollection<Transaction>('transactions', 'date')
  const [now] = useState(() => new Date())
  const current = format(now, 'yyyy-MM')
  const monthItems = items.filter((t) => monthKey(t.date) === current)
  const sum = totals(monthItems)
  const series = monthlySeries(items, 6, now).map((m) => ({ ...m, label: MONTHS[Number(m.key.slice(5)) - 1] }))
  const byCategory = expensesByCategory(monthItems)

  return (
    <section className="space-y-6">
      <PageHeader title="Visão geral" subtitle="Resumo do mês atual e do mercado" />
      {error && <ErrorState error={error} compact />}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Saldo do mês" value={formatBRL(sum.balance)} tone={sum.balance >= 0 ? 'good' : 'bad'} />
        <StatCard label="Receitas" value={formatBRL(sum.income)} tone="good" />
        <StatCard label="Despesas" value={formatBRL(sum.expense)} tone="bad" />
        <StatCard label="Taxa de poupança" value={formatPct(sum.savingsRate, 1)} hint="% da receita que sobrou" />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card title="Receitas × despesas (6 meses)" className="lg:col-span-3">
          {loading ? <p className="text-sm text-slate-500">Carregando…</p> : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={series}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" /><YAxis tickFormatter={(v) => `${v / 1000}k`} width={40} />
                <Tooltip formatter={(v) => formatBRL(Number(v))} /><Legend />
                <Bar dataKey="income" name="Receitas" fill="#059669" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="Despesas" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
        <Card title="Despesas por categoria" className="lg:col-span-2">
          {byCategory.length === 0 ? <p className="text-sm text-slate-500">Sem despesas neste mês.</p> : (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={byCategory} dataKey="value" nameKey="category" innerRadius={55} outerRadius={90}>
                  {byCategory.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v) => formatBRL(Number(v))} /><Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      <MarketWidget />
    </section>
  )
}
