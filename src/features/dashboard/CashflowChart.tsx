import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisLine, axisTick, legendText, tooltipStyle } from '@/components/ui/chartParts'
import { CHART } from '@/lib/chartTheme'
import { formatBRL, formatCompact } from '@/lib/format'
import { monthLabel } from '@/lib/month'

export interface MonthPoint { key: string; label: string; income: number; expense: number }

const full = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

/**
 * Receitas × despesas por mês. Segue as regras de marcas do dataviz: barras finas (≤ 24 px) com a ponta
 * arredondada e a base reta, 2 px de respiro entre elas, grade sólida em hairline e legenda em cor de
 * texto (a cor identifica só o quadrinho). A tabela embaixo é o equivalente acessível do gráfico.
 */
export function CashflowChart({ data }: { data: MonthPoint[] }) {
  const max = Math.max(0, ...data.flatMap((d) => [d.income, d.expense]))
  // números por extenso até 10 mil e compactos acima disso, um estilo só por eixo
  const tick = (v: number) => (max >= 10_000 ? formatCompact(v) : full.format(v))

  return (
    <>
      {/* Na impressão o gráfico some (ele não se redimensiona para o papel) e a tabela abaixo aparece aberta. */}
      <div className="print:hidden">
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={data} barGap={2} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis dataKey="label" tickLine={false} axisLine={axisLine} tick={axisTick} />
          <YAxis width="auto" tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={tick} tick={axisTick} />
          <Tooltip formatter={(v) => formatBRL(Number(v))} cursor={{ fill: CHART.cursor }} contentStyle={tooltipStyle} />
          {/* itemSorter={null}: sem isso o Recharts ordena a legenda por nome e ela fica diferente da ordem das barras */}
          <Legend iconType="square" iconSize={10} formatter={legendText} itemSorter={null} />
          <Bar dataKey="income" name="Receitas" fill={CHART.income} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          <Bar dataKey="expense" name="Despesas" fill={CHART.expense} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-slate-600 hover:text-slate-900 print:hidden">Ver dados em tabela</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full tabular-nums">
            <caption className="sr-only">Receitas e despesas por mês</caption>
            <thead className="text-left text-xs text-slate-500">
              <tr><th scope="col" className="py-1 font-medium">Mês</th><th scope="col" className="text-right font-medium">Receitas</th><th scope="col" className="text-right font-medium">Despesas</th><th scope="col" className="text-right font-medium">Saldo</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((d) => (
                <tr key={d.key}>
                  <th scope="row" className="py-1.5 text-left font-normal">{monthLabel(d.key)}</th>
                  <td className="text-right">{formatBRL(d.income)}</td>
                  <td className="text-right">{formatBRL(d.expense)}</td>
                  <td className="text-right">{formatBRL(d.income - d.expense)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}
