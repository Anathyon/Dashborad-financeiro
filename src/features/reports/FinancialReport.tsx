import { ArrowDown, ArrowUp, FileDown, Printer } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { DateRangeFields } from '@/components/ui/DateRangeFields'
import { Button, Card, ErrorState, Field, inputClass, Skeleton, StatCard, type Delta } from '@/components/ui/primitives'
import type { Transaction, TransactionType } from '@/db'
import { useAccounts } from '@/features/accounts/useAccounts'
import { CashflowChart } from '@/features/dashboard/CashflowChart'
import { toBrlTransactions } from '@/features/transactions/currency'
import { transactionsToCsv } from '@/features/transactions/export'
import { describeTransaction } from '@/features/transactions/installments'
import { totals } from '@/features/transactions/summary'
import { cn } from '@/lib/cn'
import { brDate } from '@/lib/dates'
import { useToday } from '@/lib/useToday'
import { downloadTextFile } from '@/lib/download'
import { formatBRL, formatPct, plural } from '@/lib/format'
import { monthsOf, periodFromParams, periodLabel, PERIOD_PRESETS, PRESET_LABELS, previousPeriod, sameLastYear, type Period, type PeriodPreset } from '@/lib/period'
import { useCollection } from '@/lib/useCollection'
import { categoryComparison, change, largest, tagTotals, totalsByMonth, yearOverYear, type CategoryRow } from './analysis'

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const th = 'py-1.5 text-right font-medium'
const td = 'py-1.5 text-right'
/** cartões inteiros na mesma página do PDF e sem a sombra (que a impressão não mostra bem) */
const printable = 'print:break-inside-avoid print:p-0 print:ring-0'

const inside = (items: readonly Transaction[], p: Period) => items.filter((t) => t.date >= p.from && t.date <= p.to)

function delta(current: number, previous: number, upIsGood: boolean, versus: string): Delta | undefined {
  if (current === 0 && previous === 0) return undefined
  return { pct: change(current, previous), upIsGood, versus }
}

/** Variação numa célula: sinal, seta e cor (a cor nunca é a única pista). */
function Change({ current, previous, upIsGood }: { current: number; previous: number; upIsGood: boolean }) {
  if (current === 0 && previous === 0) return <span className="text-slate-500">—</span>
  const pct = change(current, previous)
  if (pct === null) return <span className="text-slate-500">novo</span>
  if (Math.abs(pct) < 0.5) return <span className="text-slate-500">estável</span>
  const good = pct > 0 === upIsGood
  const Icon = pct > 0 ? ArrowUp : ArrowDown
  return (
    <span className={cn('inline-flex items-center gap-0.5', good ? 'text-emerald-700' : 'text-red-700')}>
      <Icon size={12} aria-hidden />{pct > 0 ? '+' : ''}{formatPct(pct, 0)}
    </span>
  )
}

/** Resumo financeiro de um período, com comparações e versão para impressão (PDF). */
export function FinancialReport() {
  const { items, loading, error } = useCollection<Transaction>('transactions', 'date')
  const { accounts, byId, rates, ratesError } = useAccounts()
  const [params, setParams] = useSearchParams()
  const today = useToday()
  const { preset, period } = periodFromParams((k) => params.get(k), today)

  // tudo em reais: lançamentos de contas em dólar/euro entram pela cotação de hoje
  const brl = useMemo(() => toBrlTransactions(items, accounts, rates), [items, accounts, rates])
  const prev = previousPeriod(period)
  const lastYear = sameLastYear(period)
  const current = inside(brl.items, period)
  const before = inside(brl.items, prev)
  const ly = inside(brl.items, lastYear)
  const sum = totals(current)
  const sumBefore = totals(before)
  const months = monthsOf(period)
  const spansYears = months[0]?.slice(0, 4) !== months.at(-1)?.slice(0, 4)
  const series = totalsByMonth(current, months).map((m) => {
    const label = MONTHS[Number(m.key.slice(5)) - 1] ?? m.key
    return { ...m, label: spansYears ? `${label}/${m.key.slice(2, 4)}` : label }
  })
  const year = Number(period.to.slice(0, 4))
  const versus = `vs ${periodLabel(prev).toLowerCase()}`

  const update = (next: Record<string, string>) => {
    const p = new URLSearchParams(params)
    for (const k of ['periodo', 'de', 'ate']) p.delete(k)
    for (const [k, v] of Object.entries(next)) p.set(k, v)
    setParams(p, { replace: true })
  }
  const choosePreset = (value: PeriodPreset) => (value === 'custom' ? update({ periodo: 'custom', de: period.from, ate: period.to }) : update({ periodo: value }))
  const exportCsv = () => {
    // a planilha sai na moeda de cada conta (como em Transações), não convertida
    const original = items.filter((t) => t.date >= period.from && t.date <= period.to)
    downloadTextFile(`relatorio-${period.from}_a_${period.to}.csv`, transactionsToCsv(original, (t) => (t.accountId ? byId.get(t.accountId) : undefined)))
  }

  if (error) return <ErrorState error={error} compact />
  if (!loading && items.length === 0) {
    return (
      <p className="rounded-xl bg-surface p-6 text-slate-600 ring-1 ring-slate-200">
        Registre ou <Link to="/importar" className="font-medium text-brand-700 hover:underline">importe um extrato</Link> para ver o relatório.
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-48">
            <Field label="Período do relatório">
              <select className={inputClass} value={preset} onChange={(e) => choosePreset(e.target.value as PeriodPreset)}>
                {PERIOD_PRESETS.map((p) => <option key={p} value={p}>{PRESET_LABELS[p]}</option>)}
              </select>
            </Field>
          </div>
          {preset === 'custom' && <DateRangeFields value={period} onChange={(p) => update({ periodo: 'custom', de: p.from, ate: p.to })} />}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" className="flex items-center gap-2 px-3 py-1.5" disabled={current.length === 0} onClick={exportCsv}>
            <FileDown size={16} aria-hidden /> Exportar CSV
          </Button>
          <Button type="button" variant="ghost" className="flex items-center gap-2 px-3 py-1.5" onClick={() => window.print()}>
            <Printer size={16} aria-hidden /> Salvar em PDF
          </Button>
        </div>
      </div>

      <div>
        <p className="hidden text-lg font-semibold print:block">Prumo · Relatório financeiro</p>
        <p className="text-sm text-slate-600">
          <strong className="text-slate-900">{periodLabel(period)}</strong> ({brDate(period.from)} a {brDate(period.to)}), comparado com {periodLabel(prev).toLowerCase()} e
          com {periodLabel(lastYear).toLowerCase()}.<span className="hidden print:inline"> Gerado em {brDate(today)}.</span>
        </p>
        <p className="mt-1 text-xs text-slate-500 print:hidden">“Salvar em PDF” abre a impressão do navegador: escolha “Salvar como PDF” como destino.</p>
      </div>

      {brl.excluded > 0 && (
        <ErrorState compact title="Totais incompletos" hint={`${plural(brl.excluded, 'lançamento', 'lançamentos')} de contas em moeda estrangeira ficaram fora porque a cotação está indisponível${ratesError ? '' : ' no momento'}.`} />
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Receitas" value={formatBRL(sum.income)} tone="good" loading={loading} delta={delta(sum.income, sumBefore.income, true, versus)} />
        <StatCard label="Despesas" value={formatBRL(sum.expense)} tone="bad" loading={loading} delta={delta(sum.expense, sumBefore.expense, false, versus)} />
        <StatCard label="Saldo do período" value={formatBRL(sum.balance)} tone={sum.balance >= 0 ? 'good' : 'bad'} loading={loading} />
        <StatCard label="Taxa de poupança" value={sum.income > 0 ? formatPct(sum.savingsRate, 1) : '—'} hint="% da receita que sobrou" loading={loading} />
      </div>

      {months.length > 1 && (
        <Card title="Receitas e despesas por mês" className={printable}>
          {loading ? <Skeleton className="h-[260px]" /> : <CashflowChart data={series} />}
        </Card>
      )}

      <CategoryTable title="Despesas por categoria" type="expense" rows={categoryComparison('expense', current, before, ly)} prev={prev} lastYear={lastYear} loading={loading} />
      <CategoryTable title="Receitas por categoria" type="income" rows={categoryComparison('income', current, before, ly)} prev={prev} lastYear={lastYear} loading={loading} />

      <Card title={`Mês a mês: ${year} × ${year - 1}`} className={printable}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm tabular-nums">
            <caption className="sr-only">Receitas e despesas de cada mês de {year} comparadas com {year - 1}</caption>
            <thead className="text-xs text-slate-500">
              <tr>
                <th scope="col" className="py-1.5 text-left font-medium">Mês</th>
                <th scope="col" className={th}>Receitas {year}</th>
                <th scope="col" className={th}>Receitas {year - 1}</th>
                <th scope="col" className={th}>Despesas {year}</th>
                <th scope="col" className={th}>Despesas {year - 1}</th>
                <th scope="col" className={th}>Variação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {yearOverYear(brl.items, year).map((r) => {
                const future = `${year}-${String(r.month).padStart(2, '0')}` > today.slice(0, 7)
                return (
                  <tr key={r.month}>
                    <th scope="row" className="py-1.5 text-left font-normal capitalize">{MONTHS[r.month - 1]}</th>
                    <td className={td}>{future ? '—' : formatBRL(r.income)}</td>
                    <td className={td}>{formatBRL(r.previousIncome)}</td>
                    <td className={td}>{future ? '—' : formatBRL(r.expense)}</td>
                    <td className={td}>{formatBRL(r.previousExpense)}</td>
                    <td className={td}>{future ? '—' : <Change current={r.expense} previous={r.previousExpense} upIsGood={false} />}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">Variação: despesas do mês contra o mesmo mês de {year - 1}.</p>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Gastos por tag" className={printable}>
          <TagTable items={current} />
        </Card>
        <Card title="Maiores despesas" className={printable}>
          {(() => {
            const top = largest(current, 'expense', 10)
            return top.length === 0 ? <p className="text-sm text-slate-500">Nenhuma despesa no período.</p> : (
              <ol className="divide-y divide-slate-100" aria-label="Maiores despesas do período">
                {top.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="block break-words font-medium">{describeTransaction(t)}</span>
                      <span className="text-xs text-slate-500">{t.category} · {brDate(t.date)}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-red-600">{formatBRL(t.amount)}</span>
                  </li>
                ))}
              </ol>
            )
          })()}
        </Card>
      </div>
    </div>
  )
}

function CategoryTable({ title, type, rows, prev, lastYear, loading }: {
  title: string; type: TransactionType; rows: CategoryRow[]; prev: Period; lastYear: Period; loading: boolean
}) {
  const upIsGood = type === 'income'
  const total = rows.reduce((s, r) => ({ value: s.value + r.value, previous: s.previous + r.previous, lastYear: s.lastYear + r.lastYear }), { value: 0, previous: 0, lastYear: 0 })
  return (
    <Card title={title} className={printable}>
      {loading ? <Skeleton className="h-32" /> : rows.length === 0 ? (
        <p className="text-sm text-slate-500">Nada neste período nem nos períodos de comparação.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm tabular-nums">
              <caption className="sr-only">{title} no período, no período anterior e no mesmo período do ano anterior</caption>
              <thead className="text-xs text-slate-500">
                <tr>
                  <th scope="col" className="py-1.5 text-left font-medium">Categoria</th>
                  <th scope="col" className={th}>No período</th>
                  <th scope="col" className={th}>% do total</th>
                  <th scope="col" className={th}>Anterior</th>
                  <th scope="col" className={th}>Variação</th>
                  <th scope="col" className={th}>Ano anterior</th>
                  <th scope="col" className={th}>Variação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.category}>
                    <th scope="row" className="py-1.5 text-left font-normal">{r.category}</th>
                    <td className={td}>{formatBRL(r.value)}</td>
                    <td className={td}>{formatPct(r.share, 1)}</td>
                    <td className={td}>{formatBRL(r.previous)}</td>
                    <td className={td}><Change current={r.value} previous={r.previous} upIsGood={upIsGood} /></td>
                    <td className={td}>{formatBRL(r.lastYear)}</td>
                    <td className={td}><Change current={r.value} previous={r.lastYear} upIsGood={upIsGood} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 font-semibold">
                <tr>
                  <th scope="row" className="py-1.5 text-left">Total</th>
                  <td className={td}>{formatBRL(total.value)}</td>
                  <td className={td}>{total.value > 0 ? formatPct(100, 1) : '—'}</td>
                  <td className={td}>{formatBRL(total.previous)}</td>
                  <td className={td}><Change current={total.value} previous={total.previous} upIsGood={upIsGood} /></td>
                  <td className={td}>{formatBRL(total.lastYear)}</td>
                  <td className={td}><Change current={total.value} previous={total.lastYear} upIsGood={upIsGood} /></td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">Anterior: {periodLabel(prev).toLowerCase()}. Ano anterior: {periodLabel(lastYear).toLowerCase()}.</p>
        </>
      )}
    </Card>
  )
}

function TagTable({ items }: { items: readonly Transaction[] }) {
  const rows = tagTotals(items)
  if (rows.length === 0) return <p className="text-sm text-slate-500">Nenhuma despesa com tag no período.</p>
  return (
    <table className="w-full text-sm tabular-nums">
      <caption className="sr-only">Gastos por tag no período</caption>
      <thead className="text-xs text-slate-500">
        <tr><th scope="col" className="py-1.5 text-left font-medium">Tag</th><th scope="col" className={th}>Lançamentos</th><th scope="col" className={th}>Total</th></tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r) => (
          <tr key={r.tag}>
            <th scope="row" className="py-1.5 text-left font-normal">#{r.tag}</th>
            <td className={td}>{r.count}</td>
            <td className={td}>{formatBRL(r.value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
