import { useId, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CHART_RANGE_LABELS, CHART_RANGE_SHORT, type ChartRange, type PricePoint } from '@/api/market'
import { axisLine, axisTick, tooltipStyle } from '@/components/ui/chartParts'
import { Card, Chip, NumberField, Skeleton } from '@/components/ui/primitives'
import { CHART } from '@/lib/chartTheme'
import { cn } from '@/lib/cn'
import { brDate } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { useReducedMotion } from '@/lib/motion'
import { axisTicks, simulateInvestment } from './analysis'
import { Change, MarketError } from './parts'
import { useAssetHistory } from './useMarket'

const RANGES = Object.keys(CHART_RANGE_LABELS) as ChartRange[]
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** Eixo: dia/mês em 1 mês, mês/ano até 5 anos e só o ano no histórico completo. */
const tickLabel = (iso: string, range: ChartRange) =>
  range === '1mo' ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : range === 'max' ? iso.slice(0, 4) : `${MONTHS[Number(iso.slice(5, 7)) - 1]}/${iso.slice(2, 4)}`


function extremes(points: readonly PricePoint[]) {
  let min = points[0]!
  let max = points[0]!
  for (const p of points) {
    if (p.close < min.close) min = p
    if (p.close > max.close) max = p
  }
  return { min, max }
}

/** Equivalente do gráfico em texto: início, mínima, máxima e último fechamento do período. */
function SummaryTable({ points, title }: { points: readonly PricePoint[]; title: string }) {
  const { min, max } = extremes(points)
  const rows: [string, PricePoint][] = [['Início', points[0]!], ['Mínima', min], ['Máxima', max], ['Último', points.at(-1)!]]
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-slate-600 hover:text-slate-900 print:hidden">Ver resumo em tabela</summary>
      <table className="mt-2 w-full tabular-nums">
        <caption className="sr-only">{title}</caption>
        <tbody className="divide-y divide-slate-100">
          {rows.map(([label, p]) => (
            <tr key={label}>
              <th scope="row" className="py-1.5 text-left font-normal">{label}</th>
              <td className="text-right">{brDate(p.date)}</td>
              <td className="text-right">{formatBRL(p.close)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

/** "Se você tivesse investido": quanto um valor aplicado no início do período valeria hoje. */
function Simulation({ points, range }: { points: readonly PricePoint[]; range: ChartRange }) {
  const [amount, setAmount] = useState(1000)
  const sim = simulateInvestment(points, amount, points[0]!.date)
  return (
    <div className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-100 sm:grid-cols-[minmax(0,12rem)_1fr]">
      <NumberField label="Se você tivesse investido" prefix="R$" value={amount} onChange={setAmount} min={0} step="100" />
      <div aria-live="polite" className="text-sm">
        {sim ? (
          <>
            <p className="text-slate-600">em {brDate(sim.start.date)} ({CHART_RANGE_LABELS[range].toLowerCase()}), hoje teria:</p>
            <dl className="mt-1 grid gap-2 sm:grid-cols-2">
              <div><dt className="text-xs text-slate-500">Só com a valorização</dt><dd className="text-lg font-semibold tabular-nums">{formatBRL(sim.priceOnly)}</dd></div>
              <div><dt className="text-xs text-slate-500">Com os proventos reinvestidos</dt><dd className="text-lg font-semibold tabular-nums">{formatBRL(sim.withDividends)}</dd></div>
            </dl>
          </>
        ) : <p className="text-slate-500">Informe um valor para simular.</p>}
      </div>
    </div>
  )
}

/** Gráfico de cotação com períodos, resumo em tabela (equivalente acessível) e simulação. */
export function PriceChart({ ticker, monthly }: { ticker: string; monthly?: PricePoint[] }) {
  const [range, setRange] = useState<ChartRange>('1y')
  // "Tudo" usa o histórico mensal que veio com os fundamentos: sem consulta extra
  const fromAsset = range === 'max' && monthly !== undefined && monthly.length > 0
  const query = useAssetHistory(ticker, range, !fromAsset)
  const history = fromAsset ? { ...query, isPending: false, isError: false, isPlaceholderData: false, data: { points: monthly } } : query
  const reduced = useReducedMotion()
  const gradient = useId().replace(/:/g, '')
  const points = history.data?.points ?? []
  const first = points[0]
  const last = points.at(-1)
  const change = first && last && first.close > 0 ? last.close / first.close - 1 : undefined

  return (
    <Card title="Cotação" action={
      <div role="group" aria-label="Período do gráfico" className="flex flex-wrap gap-1">
        {RANGES.map((r) => (
          <Chip key={r} active={range === r} onClick={() => setRange(r)} aria-label={CHART_RANGE_LABELS[r]} title={CHART_RANGE_LABELS[r]} className="px-2.5 py-1 text-xs">
            {CHART_RANGE_SHORT[r]}
          </Chip>
        ))}
      </div>
    }>
      {history.isPending ? <Skeleton className="h-64" />
      : history.isError && points.length === 0 ? <MarketError error={history.error} onRetry={() => history.refetch()} what="o histórico desse período" />
      : first && last ? (
        <>
          <p className="mb-2 text-sm text-slate-600">
            {CHART_RANGE_LABELS[range]}: <Change value={change} />
            <span className="ml-1 text-xs text-slate-500">(só a cotação, sem proventos)</span>
          </p>
          <div className={cn('print:hidden transition-opacity motion-reduce:transition-none', history.isPlaceholderData && 'opacity-50')} aria-hidden>
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CHART.accent} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={CHART.accent} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="date" tickLine={false} axisLine={axisLine} tick={axisTick} minTickGap={16} ticks={axisTicks(points, range)} interval={range === '1mo' ? 'preserveStartEnd' : 0} tickFormatter={(v: string) => tickLabel(v, range)} />
                <YAxis width="auto" tickLine={false} axisLine={false} tick={axisTick} domain={['auto', 'auto']} tickFormatter={(v: number) => formatBRL(v).replace(/,00$/, '')} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelFormatter={(v) => brDate(String(v))}
                  formatter={(v) => [formatBRL(Number(v)), 'Fechamento']}
                  cursor={{ stroke: CHART.axis, strokeDasharray: '3 3' }}
                />
                <Area
                  type="monotone" dataKey="close" stroke={CHART.accent} strokeWidth={2} fill={`url(#${gradient})`}
                  dot={false} activeDot={{ r: 4, stroke: CHART.surface, strokeWidth: 2 }}
                  isAnimationActive={!reduced} animationDuration={600}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <SummaryTable points={points} title={`Cotação de ${ticker}: ${CHART_RANGE_LABELS[range]}`} />
          <Simulation points={points} range={range} />
        </>
      ) : <p className="text-sm text-slate-500">Sem cotações nesse período.</p>}
    </Card>
  )
}
