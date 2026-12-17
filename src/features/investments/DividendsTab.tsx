import { zodResolver } from '@hookform/resolvers/zod'
import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisLine, axisTick, tooltipStyle } from '@/components/ui/chartParts'
import { RankedBars } from '@/components/ui/RankedBars'
import { Button, Card, ErrorState, Field, inputClass, StatCard } from '@/components/ui/primitives'
import { DIVIDEND_KIND_LABELS } from '@/db'
import { CHART } from '@/lib/chartTheme'
import { cn } from '@/lib/cn'
import { addMonthsIso, brDate, todayIso } from '@/lib/dates'
import { formatBRL, formatCompact, formatPct } from '@/lib/format'
import { blankMissing, optionalNumber } from '@/lib/forms'
import { monthLabel, shiftMonth } from '@/lib/month'
import { dividendsByMonth, dividendsByTicker, dividendTotals, yieldOnCost } from './dividends'
import { DIVIDEND_KINDS, dividendSchema, type DividendForm } from './schema'
import { largeDividendMonths, TAX_RULES } from './tax'
import type { Portfolio } from './usePortfolio'

// blankMissing + shouldUnregister: o reset limpa de verdade o IR retido (ver lib/forms.ts)
const empty = (): DividendForm => blankMissing<DividendForm>({ ticker: '', kind: 'dividend', amount: NaN, date: todayIso(), withheld: undefined })
const icon = 'rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-brand-600'
const PAGE = 50
const shortMonth = (key: string) => monthLabel(key).slice(0, 3)

export function DividendsTab({ portfolio }: { portfolio: Portfolio }) {
  const { dividends, ledger, totalCost, today } = portfolio
  const [failed, setFailed] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const { register, handleSubmit, reset, setFocus, formState: { errors, isSubmitting } } =
    useForm<DividendForm>({ resolver: zodResolver(dividendSchema), defaultValues: empty(), shouldUnregister: true })
  const [focusRequest, setFocusRequest] = useState(0)
  useEffect(() => { if (focusRequest > 0) setFocus('ticker') }, [focusRequest, setFocus])

  const items = dividends.items
  const totals = dividendTotals(items, today)
  const yoc = yieldOnCost(totals.last12, totalCost)
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(today.slice(0, 7), i - 11))
  const byMonth = dividendsByMonth(items, months).map((m) => ({ ...m, label: shortMonth(m.key) }))
  const byTicker = dividendsByTicker(items, addMonthsIso(today, -12))
  const large = largeDividendMonths(items)
  const tickers = [...new Set([...ledger.positions, ...ledger.closed].map((p) => p.ticker))].sort()
  const max = Math.max(0, ...byMonth.map((m) => m.amount))

  const onSubmit = handleSubmit((v) => {
    setFailed(null)
    const data = { ...v, ticker: v.ticker.trim().toUpperCase(), withheld: v.withheld ? v.withheld : undefined }
    dividends.repo.add(data).catch(() => setFailed(data.ticker))
    reset({ ...empty(), kind: v.kind, date: v.date })
    setFocusRequest((n) => n + 1)
  })

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard label="Proventos em 12 meses" value={formatBRL(totals.last12)} loading={dividends.loading} />
        <StatCard label={`Recebido em ${today.slice(0, 4)}`} value={formatBRL(totals.thisYear)} loading={dividends.loading} />
        <div className="col-span-2 lg:col-span-1">
          <StatCard label="Rendimento sobre o custo (12 meses)" value={yoc === null ? '—' : formatPct(yoc)} loading={dividends.loading}
            hint={yoc === null ? 'Sem posições em carteira' : 'Proventos ÷ custo atual da carteira'} />
        </div>
      </div>

      <Card title="Registrar provento">
        <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-6">
          <Field label="Ativo" error={errors.ticker?.message}>
            <input autoComplete="off" list="dividend-tickers" className={cn(inputClass, 'uppercase')} placeholder="ITUB4" {...register('ticker')} />
          </Field>
          {/* sugestões com os ativos da carteira (o Field aceita um único filho, que recebe os atributos de acessibilidade) */}
          <datalist id="dividend-tickers">{tickers.map((t) => <option key={t} value={t} />)}</datalist>
          <Field label="Tipo de provento"><select className={inputClass} {...register('kind')}>
            {DIVIDEND_KINDS.map((k) => <option key={k} value={k}>{DIVIDEND_KIND_LABELS[k]}</option>)}</select></Field>
          <Field label="Valor recebido (R$)" error={errors.amount?.message} hint="O que caiu na conta">
            <input type="number" inputMode="decimal" step="0.01" min={0} className={inputClass} {...register('amount', { valueAsNumber: true })} />
          </Field>
          <Field label="IR retido (R$, opcional)" error={errors.withheld?.message} hint="JCP: 15% na fonte">
            <input type="number" inputMode="decimal" step="0.01" min={0} className={inputClass} {...register('withheld', { setValueAs: optionalNumber })} />
          </Field>
          <Field label="Data do pagamento" error={errors.date?.message}><input type="date" className={inputClass} {...register('date')} /></Field>
          <div className="flex items-end"><Button disabled={isSubmitting} className="w-full">Adicionar provento</Button></div>
        </form>
        {failed && (
          <div className="mt-3">
            <ErrorState compact title="Não foi possível salvar" hint={`O servidor recusou o provento de ${failed}. Confira os dados e tente de novo.`} />
          </div>
        )}
      </Card>

      {large.length > 0 && (
        <div role="note" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
          <p className="font-medium">Dividendos acima de {formatBRL(TAX_RULES.largeDividend)} de uma mesma empresa no mês</p>
          <p className="mt-1">
            Desde 2026 há retenção de {TAX_RULES.largeDividendPct}% na fonte sobre o total do mês nesses casos (Lei 15.270/2025):{' '}
            {large.map((l) => `${l.ticker} em ${monthLabel(l.month)} (${formatBRL(l.amount)})`).join('; ')}. Confira o informe de rendimentos.
          </p>
        </div>
      )}

      {dividends.error ? <ErrorState error={dividends.error} compact /> : dividends.loading ? <p className="text-sm text-slate-500">Carregando…</p> : items.length === 0 ? (
        <Card title="Proventos recebidos"><p className="text-sm text-slate-500">Nenhum provento registrado.</p></Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card title="Proventos por mês" className="lg:col-span-2">
              <div className="print:hidden">
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={byMonth} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke={CHART.grid} />
                    <XAxis dataKey="label" tickLine={false} axisLine={axisLine} tick={axisTick} />
                    <YAxis width="auto" tickLine={false} axisLine={false} tickFormatter={(v: number) => (max >= 10_000 ? formatCompact(v) : String(Math.round(v)))} tick={axisTick} />
                    <Tooltip formatter={(v) => formatBRL(Number(v))} labelFormatter={(_l, p) => (p[0] ? monthLabel(String((p[0].payload as { key: string }).key)) : '')} cursor={{ fill: CHART.cursor }} contentStyle={tooltipStyle} />
                    <Bar dataKey="amount" name="Proventos" fill={CHART.accent} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-slate-600 hover:text-slate-900 print:hidden">Ver dados em tabela</summary>
                <table className="mt-2 w-full tabular-nums">
                  <caption className="sr-only">Proventos por mês</caption>
                  <thead className="text-left text-xs text-slate-500"><tr><th scope="col" className="py-1 font-medium">Mês</th><th scope="col" className="text-right font-medium">Proventos</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {byMonth.map((m) => <tr key={m.key}><th scope="row" className="py-1.5 text-left font-normal">{monthLabel(m.key)}</th><td className="text-right">{formatBRL(m.amount)}</td></tr>)}
                  </tbody>
                </table>
              </details>
            </Card>
            <Card title="Por ativo (12 meses)">
              {byTicker.length === 0 ? <p className="text-sm text-slate-500">Nada nos últimos 12 meses.</p> : (
                <RankedBars rows={byTicker.map((t) => ({ key: t.ticker, label: t.ticker, value: t.amount }))} format={formatBRL} />
              )}
            </Card>
          </div>

          <Card title="Proventos recebidos">
            <ul className="divide-y divide-slate-100">
              {(showAll ? items : items.slice(0, PAGE)).map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{d.ticker} <span className="text-xs font-normal text-slate-500">{DIVIDEND_KIND_LABELS[d.kind]}</span></p>
                    <p className="text-xs text-slate-500">{brDate(d.date)}{d.withheld ? ` · IR retido ${formatBRL(d.withheld)}` : ''}</p>
                  </div>
                  <div className="flex shrink-0 items-center">
                    <span className="mr-1 text-sm font-semibold tabular-nums text-emerald-700 sm:mr-2">{formatBRL(d.amount)}</span>
                    <button type="button" aria-label={`Excluir provento de ${d.ticker} de ${brDate(d.date)}`} className={icon}
                      onClick={() => { if (confirm(`Remover este provento de ${d.ticker}?`)) void dividends.repo.remove(d.id) }}>
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {!showAll && items.length > PAGE && (
              <div className="mt-3 flex items-center justify-between gap-3 text-sm text-slate-500">
                <span>Exibindo {PAGE} de {items.length}</span>
                <Button type="button" variant="ghost" onClick={() => setShowAll(true)}>Mostrar todos</Button>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  )
}
