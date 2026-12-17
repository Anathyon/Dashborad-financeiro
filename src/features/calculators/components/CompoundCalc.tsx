import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisLine, axisTick, legendText, tooltipStyle } from '@/components/ui/chartParts'
import { Card, NumberField } from '@/components/ui/primitives'
import { CHART } from '@/lib/chartTheme'
import { formatBRL, formatCompact } from '@/lib/format'
import { SaveAsGoal } from '@/features/planning/SaveAsGoal'
import { simulateCompound } from '../lib/compound-interest'
import { Empty, Stats } from './Result'

export interface CompoundDefaults { initial?: number; monthly?: number; rate?: number; years?: number }
const NO_DEFAULTS: CompoundDefaults = {}

export function CompoundCalc({ defaults = NO_DEFAULTS }: { defaults?: CompoundDefaults }) {
  const [initial, setInitial] = useState(defaults.initial ?? 1000)
  const [monthly, setMonthly] = useState(defaults.monthly ?? 500)
  const [rate, setRate] = useState(defaults.rate ?? 10)
  const [years, setYears] = useState(defaults.years ?? 10)
  const valid = [initial, monthly, rate, years].every(Number.isFinite) && years > 0 && years <= 80

  const data = useMemo(() => (valid ? simulateCompound({ initial, monthlyContribution: monthly, annualRate: rate, years }) : []), [valid, initial, monthly, rate, years])
  const last = data.at(-1)
  // um ponto por ano — mais o último mês, para períodos que não fecham em anos inteiros (ex.: 1,5 ano)
  const chart = data.filter((p) => p.month % 12 === 0 || p === last).map((p) => ({ ...p, year: Number((p.month / 12).toFixed(2)) }))

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card title="Parâmetros" className="space-y-3">
        <NumberField label="Valor inicial" prefix="R$" value={initial} onChange={setInitial} />
        <NumberField label="Aporte mensal" prefix="R$" value={monthly} onChange={setMonthly} />
        <NumberField label="Taxa de juros anual" suffix="% a.a." value={rate} onChange={setRate} />
        <NumberField label="Período" suffix="anos" value={years} onChange={setYears} min={0.1} />
      </Card>
      <div className="space-y-4 lg:col-span-2">
        {!last ? <Empty>Preencha os campos (período entre 1 e 80 anos).</Empty> : (
          <>
            <Stats items={[
              { label: 'Valor final', value: formatBRL(last.balance), tone: 'good' },
              { label: 'Total investido', value: formatBRL(last.invested) },
              { label: 'Juros acumulados', value: formatBRL(last.interest), tone: 'good', hint: `${((last.interest / (last.balance || 1)) * 100).toFixed(0)}% do total` },
            ]} />
            <SaveAsGoal target={last.balance} saved={initial} annualRate={rate} months={Math.round(years * 12)} />
            <Card title="Evolução do patrimônio">
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="year" type="number" domain={[0, 'dataMax']} tickLine={false} axisLine={axisLine}
                    tickFormatter={(y) => `${y}a`} tick={axisTick} />
                  <YAxis width="auto" tickLine={false} axisLine={false} tickFormatter={formatCompact} tick={axisTick} />
                  <Tooltip formatter={(v) => formatBRL(Number(v))} labelFormatter={(y) => `Ano ${y}`} contentStyle={tooltipStyle} />
                  <Legend iconType="square" iconSize={10} formatter={legendText} itemSorter={null} />
                  {/* linhas de 2 px e preenchimento leve (lavagem), nunca blocos saturados. Sem animação: o gráfico refaz
                      a cada tecla digitada e uma animação de 1,5 s a cada vez deixaria a calculadora arrastada. */}
                  <Area dataKey="invested" name="Investido" stackId="1" stroke={CHART.muted} strokeWidth={2} fill={CHART.muted} fillOpacity={0.18} isAnimationActive={false} />
                  <Area dataKey="interest" name="Juros" stackId="1" stroke={CHART.income} strokeWidth={2} fill={CHART.income} fillOpacity={0.18} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-slate-600 hover:text-slate-900">Ver dados em tabela</summary>
                <div className="mt-2 max-h-72 overflow-auto">
                  <table className="w-full tabular-nums">
                    <caption className="sr-only">Evolução do patrimônio ano a ano</caption>
                    <thead className="sticky top-0 bg-surface text-left text-xs text-slate-500">
                      <tr><th scope="col" className="py-1 font-medium">Ano</th><th scope="col" className="text-right font-medium">Investido</th><th scope="col" className="text-right font-medium">Juros</th><th scope="col" className="text-right font-medium">Total</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {chart.filter((p) => p.month > 0).map((p) => (
                        <tr key={p.month}>
                          <th scope="row" className="py-1.5 text-left font-normal">{p.year}</th>
                          <td className="text-right">{formatBRL(p.invested)}</td>
                          <td className="text-right">{formatBRL(p.interest)}</td>
                          <td className="text-right">{formatBRL(p.balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}
