import { CircleDollarSign } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ASSET_CLASS_LABELS } from '@/db'
import { cn } from '@/lib/cn'
import { brDate } from '@/lib/dates'
import { formatBRL, formatPct, formatQuantity } from '@/lib/format'
import { formatMoney } from '@/lib/money'
import { describeTerms } from './fixedIncome'
import type { PortfolioRow } from './usePortfolio'

const th = 'py-2 pr-4 font-medium last:pr-0'
const icon = 'rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600'

/** Preço atual e de onde ele veio (cotação, preço informado, estimativa da renda fixa ou nada). */
function currentPrice(r: PortfolioRow) {
  if (r.source === 'quote' && r.quote?.data) return formatBRL(r.quote.data.price)
  if (r.source === 'manual' && r.manual) return <>{formatMoney(r.manual.price, r.p.currency)}<span className="block text-xs text-slate-500">informado em {brDate(r.manual.date)}</span></>
  if (r.source === 'estimate') return <span className="text-slate-500">estimado</span>
  if (r.quote?.isPending) return '…'
  if (r.quote?.isError) return <span title="Cotação indisponível" className="text-amber-700">indisp.</span>
  return '—'
}

export function PositionsTable({ rows, onPrice }: { rows: PortfolioRow[]; onPrice: (key: string) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr>
            <th scope="col" className={th}>Ativo</th>
            <th scope="col" className={cn(th, 'text-right')}>Qtd.</th>
            <th scope="col" className={cn(th, 'hidden text-right sm:table-cell')}>Preço médio</th>
            <th scope="col" className={cn(th, 'hidden text-right sm:table-cell')}>Preço atual</th>
            <th scope="col" className={cn(th, 'text-right')}>Valor atual</th>
            <th scope="col" className={cn(th, 'text-right')}>Resultado</th>
            <th scope="col" className="w-0 py-2"><span className="sr-only">Ações</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 tabular-nums">
          {rows.map((r) => {
            const { p, value, result, resultPct, priced, estimate, source } = r
            const price = currentPrice(r)
            return (
              <tr key={p.key}>
                <td className="py-3 pr-3 sm:pr-4">
                  {(p.assetClass === 'stock' || p.assetClass === 'fii') && /^[A-Z0-9]{4,10}$/.test(p.ticker)
                    ? <Link to={`/ativos/${p.ticker}`} title={`Ver dados de ${p.ticker} no mercado`} className="font-semibold text-brand-700 underline-offset-2 hover:underline">{p.ticker}</Link>
                    : <span className="font-semibold">{p.ticker}</span>}{' '}
                  <span className="text-xs text-slate-500">{ASSET_CLASS_LABELS[p.assetClass]}</span>
                  {p.fixed && <span className="block text-xs text-slate-500">{describeTerms(p.fixed)}</span>}
                  {/* no celular as colunas de preço médio e preço atual saem da tabela (que rolaria para o lado e esconderia o resultado) e vêm aqui */}
                  <span className="mt-0.5 block text-xs text-slate-500 sm:hidden">PM {formatMoney(p.averagePrice, p.currency)}</span>
                  <span className="block text-xs text-slate-500 sm:hidden">Atual {price}</span>
                </td>
                <td className="pr-4 text-right">{formatQuantity(p.quantity)}</td>
                <td className="hidden pr-4 text-right sm:table-cell">{formatMoney(p.averagePrice, p.currency)}</td>
                <td className="hidden pr-4 text-right sm:table-cell">{price}</td>
                <td className="pr-4 text-right">
                  {formatBRL(value)}
                  {source === 'estimate' && estimate && estimate.tax > 0 && <span className="block text-xs text-slate-500">líquido ≈ {formatBRL(estimate.net)}</span>}
                </td>
                <td className={cn('pr-2 text-right', !priced ? 'text-slate-500' : result >= 0 ? 'text-emerald-700' : 'text-red-600')}>
                  {priced ? <>{formatBRL(result)}<span className="block text-xs">{formatPct(resultPct ?? 0)}</span></> : '—'}
                </td>
                <td className="text-right">
                  {source !== 'quote' && (
                    <button type="button" aria-label={`Informar preço de ${p.ticker}`} title="Informar preço atual" onClick={() => onPrice(p.key)} className={icon}>
                      <CircleDollarSign size={16} aria-hidden />
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
