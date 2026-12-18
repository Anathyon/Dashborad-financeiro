import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { CashDividend } from '@/api/market'
import { axisLine, axisTick, tooltipStyle } from '@/components/ui/chartParts'
import { Card } from '@/components/ui/primitives'
import { CHART } from '@/lib/chartTheme'
import { brDate } from '@/lib/dates'
import { formatBRL, formatQuantity } from '@/lib/format'
import { useReducedMotion } from '@/lib/motion'
import { isIncomeDividend, upcomingDividends, type YearDividends } from './analysis'
import { dividendTypeLabel, formatFraction, formatPerShare as perShare } from './format'
import { Metric } from './parts'

const PAGE = 20

export function AssetDividends({ dividends, yearly, dps12m, price, quantity, today }: {
  dividends: CashDividend[]; yearly: YearDividends[]; dps12m: number; price?: number
  /** quantas cotas/ações a pessoa tem (para estimar quanto recebe) */
  quantity?: number; today: string
}) {
  const reduced = useReducedMotion()
  const [showAll, setShowAll] = useState(false)
  const upcoming = upcomingDividends(dividends, today)
  const thisYear = Number(today.slice(0, 4))
  const past5 = yearly.filter((y) => y.year < thisYear && y.year >= thisYear - 5)
  const avgYield = past5.length && past5.every((y) => y.yield !== undefined) ? past5.reduce((s, y) => s + y.yield!, 0) / past5.length : undefined
  const list = showAll ? dividends : dividends.slice(0, PAGE)

  if (dividends.length === 0) return <Card title="Proventos"><p className="text-sm text-slate-500">Nenhum provento em dinheiro registrado para este ativo.</p></Card>

  return (
    <Card title="Proventos">
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Metric label="Dividend yield (12 meses)" value={price ? formatFraction(dps12m / price) : '—'} help="Soma dos proventos por ação com data-com nos últimos 12 meses, dividida pela cotação atual. Amortizações ficam de fora." />
        <Metric label="Proventos por ação (12 meses)" value={perShare(dps12m)} />
        <Metric label="Yield médio (5 anos)" value={formatFraction(avgYield)} help="Média do yield de cada um dos últimos 5 anos completos (proventos do ano ÷ cotação no fim do ano)." />
        <Metric label="Anos com proventos" value={`${past5.length} de 5`} help="Em quantos dos últimos 5 anos completos houve pagamento." />
      </dl>

      {upcoming.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">Próximos pagamentos</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {upcoming.map((d) => (
              <li key={`${d.comDate}-${d.type}-${d.rate}-${d.paymentDate ?? ''}`} className="rounded-lg bg-brand-50 p-3 text-sm ring-1 ring-brand-100">
                <p className="font-medium">{dividendTypeLabel(d.type)} de {perShare(d.rate)} por {quantity === undefined ? 'ação/cota' : 'unidade'}</p>
                <p className="text-xs text-slate-600">Data-com {brDate(d.comDate)} · {d.paymentDate ? `pagamento em ${brDate(d.paymentDate)}` : 'pagamento ainda sem data'}</p>
                {quantity !== undefined && quantity > 0 && d.comDate >= today && (
                  <p className="mt-1 text-xs font-medium text-brand-800">Com {formatQuantity(quantity)} hoje, você receberia cerca de {formatBRL(quantity * d.rate)} (bruto)</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {yearly.length > 1 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold">Proventos por ação em cada ano</h3>
          <div className="mt-2 print:hidden" aria-hidden>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={yearly} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="year" tickLine={false} axisLine={axisLine} tick={axisTick} />
                <YAxis width="auto" tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(v: number) => formatBRL(v)} />
                <Tooltip
                  cursor={{ fill: CHART.cursor }}
                  contentStyle={tooltipStyle}
                  formatter={(v, _n, item) => {
                    const y = (item.payload as YearDividends).yield
                    return [`${perShare(Number(v))}${y !== undefined ? ` · yield ${formatFraction(y)}` : ''}`, 'Por ação']
                  }}
                />
                <Bar dataKey="total" name="Por ação" fill={CHART.income} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={!reduced} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-slate-600 hover:text-slate-900 print:hidden">Ver por ano em tabela</summary>
            <table className="mt-2 w-full tabular-nums">
              <caption className="sr-only">Proventos por ação e yield em cada ano</caption>
              <thead className="text-left text-xs text-slate-500">
                <tr><th scope="col" className="py-1 font-medium">Ano</th><th scope="col" className="text-right font-medium">Por ação</th><th scope="col" className="text-right font-medium">Yield</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...yearly].reverse().map((y) => (
                  <tr key={y.year}>
                    <th scope="row" className="py-1.5 text-left font-normal">{y.year}{y.year === thisYear ? ' (até hoje)' : ''}</th>
                    <td className="text-right">{perShare(y.total)}</td>
                    <td className="text-right">{formatFraction(y.yield)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      )}

      <div className="mt-5">
        <h3 className="text-sm font-semibold">Histórico</h3>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full whitespace-nowrap text-xs tabular-nums sm:text-sm">
            <caption className="sr-only">Histórico de proventos</caption>
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th scope="col" className="py-1 pr-3 font-medium">Tipo</th>
                <th scope="col" className="py-1 pr-3 font-medium">Data-com</th>
                <th scope="col" className="py-1 pr-3 font-medium">Pagamento</th>
                <th scope="col" className="py-1 text-right font-medium">Por ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((d) => (
                <tr key={`${d.comDate}-${d.type}-${d.rate}-${d.paymentDate ?? ''}`} className={isIncomeDividend(d) ? undefined : 'text-slate-500'}>
                  <td className="py-1.5 pr-3">{dividendTypeLabel(d.type)}</td>
                  <td className="py-1.5 pr-3">{brDate(d.comDate)}</td>
                  <td className="py-1.5 pr-3">{d.paymentDate ? brDate(d.paymentDate) : '—'}</td>
                  <td className="py-1.5 text-right">{perShare(d.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {dividends.length > PAGE && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-2 text-sm font-medium text-brand-700 underline-offset-2 hover:underline">
            {showAll ? 'Mostrar menos' : `Mostrar todos (${dividends.length})`}
          </button>
        )}
        <p className="mt-2 text-xs text-slate-500">Valores brutos por ação, antes de qualquer imposto retido na fonte (como o do JCP). Amortizações, em cinza, devolvem capital e não entram no yield.</p>
      </div>
    </Card>
  )
}
