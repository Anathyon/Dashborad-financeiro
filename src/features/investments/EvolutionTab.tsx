import type { UseQueryResult } from '@tanstack/react-query'
import { useMemo } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useIndexHistory, useSgsHistory } from '@/api/queries'
import { axisLine, axisTick, legendText, tooltipStyle } from '@/components/ui/chartParts'
import { Card, StatCard } from '@/components/ui/primitives'
import { CHART } from '@/lib/chartTheme'
import { cn } from '@/lib/cn'
import { formatBRL, formatCompact } from '@/lib/format'
import { HttpError } from '@/lib/http'
import { roundMoney } from '@/lib/money'
import { monthLabel, shiftMonth } from '@/lib/month'
import { benchmarkValue, flowSummary, portfolioFlows } from './benchmarks'
import { costByMonth } from './positions'
import { dailyFactor, monthlyFactor, priceFactor, type Factor } from './rates'
import type { Portfolio } from './usePortfolio'

const full = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
/** no máximo 10 anos no gráfico (a tabela e a comparação usam todo o histórico) */
const MAX_MONTHS = 120

function monthsBetween(first: string, last: string): string[] {
  const out: string[] = []
  for (let m = first; m <= last && out.length < 2400; m = shiftMonth(m, 1)) out.push(m)
  return out.slice(-MAX_MONTHS)
}

interface Benchmark {
  name: string
  query: UseQueryResult<unknown>
  factor: Factor | null
  note?: string
}

export function EvolutionTab({ portfolio }: { portfolio: Portfolio }) {
  const { ops, dividends, snapshots, first, totalValue, totalCost, today } = portfolio
  const month = today.slice(0, 7)

  const data = useMemo(() => {
    if (!first) return []
    const months = monthsBetween(first.slice(0, 7), month)
    const cost = costByMonth(ops.items, months)
    const value = new Map(snapshots.items.map((s) => [s.id, s.value]))
    // o mês corrente usa o valor ao vivo; os anteriores, a fotografia gravada (quando existe)
    return months.map((key) => ({
      key,
      label: `${monthLabel(key).slice(0, 3)}/${key.slice(2, 4)}`,
      cost: cost.get(key) ?? 0,
      value: key === month ? totalValue : (value.get(key) ?? null),
    }))
  }, [first, month, ops.items, snapshots.items, totalValue])

  const flows = useMemo(() => portfolioFlows(ops.items, dividends.items), [ops.items, dividends.items])
  const summary = flowSummary(flows, totalValue)

  const cdi = useSgsHistory('cdi', first)
  const ipca = useSgsHistory('ipca', first)
  const ibov = useIndexHistory(first)
  const benchmarks: Benchmark[] = [
    { name: 'CDI', query: cdi, factor: cdi.data ? dailyFactor(cdi.data) : null },
    { name: 'IPCA (inflação)', query: ipca, factor: ipca.data ? monthlyFactor(ipca.data) : null },
    {
      name: 'Ibovespa', query: ibov, factor: ibov.data ? priceFactor(ibov.data) : null,
      note: ibov.error instanceof HttpError && ibov.error.status === 403
        ? 'O plano atual da brapi não cobre esse período (o gratuito tem só 3 meses de histórico).'
        : undefined,
    },
  ]

  const max = Math.max(0, ...data.flatMap((d) => [d.cost, d.value ?? 0]))
  const tick = (v: number) => (max >= 10_000 ? formatCompact(v) : full.format(v))
  const pastSnapshots = data.filter((d) => d.key !== month && d.value !== null).length

  if (!first) {
    return <Card title="Evolução da carteira"><p className="text-sm text-slate-500">Registre operações para acompanhar a evolução e comparar com os indicadores.</p></Card>
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard label="Aportes" value={formatBRL(summary.invested)} hint="Soma das compras" />
        <StatCard label="Retiradas" value={formatBRL(summary.withdrawn)} hint="Vendas e proventos" />
        <div className="col-span-2 lg:col-span-1">
          <StatCard label="Ganho total" value={formatBRL(summary.gain)} tone={summary.gain >= 0 ? 'good' : 'bad'} hint="Valor atual + retiradas − aportes" />
        </div>
      </div>

      <Card title="Evolução da carteira">
        <div className="print:hidden">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="label" tickLine={false} axisLine={axisLine} tick={axisTick} minTickGap={16} />
              <YAxis width="auto" tickLine={false} axisLine={false} tickFormatter={tick} tick={axisTick} />
              <Tooltip formatter={(v) => formatBRL(Number(v))} contentStyle={tooltipStyle} />
              <Legend iconType="plainline" formatter={legendText} itemSorter={null} />
              <Line type="monotone" dataKey="cost" name="Investido" stroke={CHART.muted} strokeWidth={2} dot={false} isAnimationActive={false} />
              {/* pontos visíveis: o valor de mercado só existe nos meses fotografados */}
              <Line type="monotone" dataKey="value" name="Valor de mercado" stroke={CHART.accent} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: CHART.surface, fill: CHART.accent }} connectNulls isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          O investido vem das suas operações. O valor de mercado de cada mês é guardado quando você abre esta página
          {pastSnapshots === 0 ? ': por enquanto só o mês atual tem esse valor.' : '.'}
        </p>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-slate-600 hover:text-slate-900 print:hidden">Ver dados em tabela</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full tabular-nums">
              <caption className="sr-only">Evolução da carteira por mês</caption>
              <thead className="text-left text-xs text-slate-500">
                <tr><th scope="col" className="py-1 font-medium">Mês</th><th scope="col" className="text-right font-medium">Investido</th><th scope="col" className="text-right font-medium">Valor de mercado</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...data].reverse().map((d) => (
                  <tr key={d.key}>
                    <th scope="row" className="py-1.5 text-left font-normal">{monthLabel(d.key)}</th>
                    <td className="text-right">{formatBRL(d.cost)}</td>
                    <td className="text-right">{d.value === null ? '—' : formatBRL(d.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Card>

      <Card title="Comparação com indicadores">
        <p className="mb-3 text-sm text-slate-600">
          Quanto você teria hoje se cada compra tivesse ido para o indicador e cada venda ou provento tivesse saído dele.
        </p>
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">Sua carteira comparada a CDI, IPCA e Ibovespa</caption>
          <thead className="text-left text-xs text-slate-500">
            <tr><th scope="col" className="py-2 font-medium">Onde</th><th scope="col" className="text-right font-medium">Valor hoje</th><th scope="col" className="text-right font-medium">Sua carteira</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr>
              <th scope="row" className="py-2 text-left font-semibold">Sua carteira</th>
              <td className="text-right font-semibold">{formatBRL(totalValue)}</td>
              <td className="text-right text-slate-500">custo {formatBRL(totalCost)}</td>
            </tr>
            {benchmarks.map((b) => {
              const value = b.factor ? benchmarkValue(flows, b.factor, today) : null
              const diff = value === null ? null : roundMoney(totalValue - value)
              return (
                <tr key={b.name}>
                  <th scope="row" className="py-2 text-left font-normal">
                    {b.name}
                    {b.note && <span className="block text-xs text-slate-500">{b.note}</span>}
                  </th>
                  <td className="text-right">{b.query.isPending ? '…' : value === null ? <span className="text-amber-700">indisponível</span> : formatBRL(value)}</td>
                  <td className={cn('text-right', diff === null ? 'text-slate-500' : diff >= 0 ? 'text-emerald-700' : 'text-red-600')}>
                    {diff === null ? '—' : `${formatBRL(Math.abs(diff))} ${diff >= 0 ? 'acima' : 'abaixo'}`}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-slate-500">
          Estimativa sem impostos nem taxas. CDI diário e IPCA mensal do Banco Central; Ibovespa pelo fechamento de cada mês (brapi).
        </p>
      </Card>
    </div>
  )
}
