import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { IncomeYear } from '@/api/market'
import { axisLine, axisTick, legendText, tooltipStyle } from '@/components/ui/chartParts'
import { Card } from '@/components/ui/primitives'
import { CHART } from '@/lib/chartTheme'
import { useReducedMotion } from '@/lib/motion'
import { ratio } from './analysis'
import { formatBigBRL, formatFraction } from './format'

/**
 * Receita e lucro líquido por ano (DRE anual). A receita é a série de contexto (cinza) e o lucro, a de destaque
 * (verde; vermelho nos anos de prejuízo). Par conferido para daltonismo: ΔE ≥ 12 nos três tipos, no claro e no escuro.
 */
export function AssetResults({ income }: { income: IncomeYear[] }) {
  const reduced = useReducedMotion()
  const rows = income.filter((r) => r.revenue !== undefined || r.netIncome !== undefined).slice(-10)
  if (rows.length === 0) return null

  return (
    <Card title="Resultados anuais">
      <div className="print:hidden" aria-hidden>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={rows} barGap={2} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            <XAxis dataKey="year" tickLine={false} axisLine={axisLine} tick={axisTick} />
            <YAxis width="auto" tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(v: number) => formatBigBRL(v).replace(/,00(?=\s)/, '')} />
            <Tooltip cursor={{ fill: CHART.cursor }} contentStyle={tooltipStyle} formatter={(v) => formatBigBRL(Number(v))} />
            <Legend iconType="square" iconSize={10} formatter={legendText} itemSorter={null} />
            <Bar dataKey="revenue" name="Receita líquida" fill={CHART.muted} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={!reduced} />
            <Bar dataKey="netIncome" name="Lucro líquido" fill={CHART.income} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={!reduced}>
              {rows.map((r) => <Cell key={r.year} fill={(r.netIncome ?? 0) < 0 ? CHART.expense : CHART.income} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-slate-600 hover:text-slate-900 print:hidden">Ver dados em tabela</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full tabular-nums">
            <caption className="sr-only">Receita, lucro e margem líquida por ano</caption>
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th scope="col" className="py-1 font-medium">Ano</th>
                <th scope="col" className="text-right font-medium">Receita líquida</th>
                <th scope="col" className="text-right font-medium">EBIT</th>
                <th scope="col" className="text-right font-medium">Lucro líquido</th>
                <th scope="col" className="text-right font-medium">Margem líquida</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...rows].reverse().map((r) => (
                <tr key={r.year}>
                  <th scope="row" className="py-1.5 text-left font-normal">{r.year}</th>
                  <td className="text-right">{formatBigBRL(r.revenue)}</td>
                  <td className="text-right">{formatBigBRL(r.ebit)}</td>
                  <td className="text-right">{formatBigBRL(r.netIncome)}</td>
                  <td className="text-right">{formatFraction(ratio(r.netIncome, r.revenue), 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  )
}
