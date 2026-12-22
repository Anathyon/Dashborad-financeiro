import { BellRing, Check, ExternalLink, Minus, X } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { AssetDetail } from '@/api/market'
import { Button, Card, inputClass, Skeleton } from '@/components/ui/primitives'
import type { WatchItem } from '@/db'
import { marginOfSafety } from '@/features/calculators/lib/fair-price'
import type { Position } from '@/features/investments/positions'
import { cn } from '@/lib/cn'
import { formatBRL, formatPct, formatQuantity, plural } from '@/lib/format'
import { safeHttpUrl } from '@/lib/safeUrl'
import type { ChecklistItem, FairValues, PeriodReturn } from './analysis'
import { formatInteger } from './format'
import { Change, MarketError } from './parts'
import { useWatchlist } from './useMarket'

/** Rentabilidade com proventos reinvestidos, nominal e descontada a inflação (IPCA). */
export function ReturnsTable({ rows, loading, ipcaMissing }: { rows: PeriodReturn[]; loading: boolean; ipcaMissing: boolean }) {
  return (
    <Card title="Rentabilidade">
      {loading ? <Skeleton className="h-40" /> : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <caption className="sr-only">Rentabilidade com proventos reinvestidos em cada período</caption>
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th scope="col" className="py-1 font-medium">Período</th>
                  <th scope="col" className="py-1 text-right font-medium">Rentabilidade</th>
                  <th scope="col" className="py-1 text-right font-medium">Acima da inflação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.months}>
                    <th scope="row" className="py-2 text-left font-normal">{r.label}</th>
                    <td className="py-2 text-right">{r.nominal === undefined ? <span className="text-slate-500">—</span> : <Change value={r.nominal} />}</td>
                    <td className="py-2 text-right">{r.real === undefined ? <span className="text-slate-500">—</span> : <Change value={r.real} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Com os proventos reinvestidos (cotação ajustada). "Acima da inflação" desconta o IPCA do período{ipcaMissing ? ' (indisponível agora)' : ''}. Vazio quando o ativo é mais novo que o período.
          </p>
        </>
      )}
    </Card>
  )
}

/** Preço justo por Graham e preço-teto por Bazin, com a margem em relação à cotação. */
export function FairPriceCard({ fair, price, kind }: { fair: FairValues; price?: number; kind: AssetDetail['kind'] }) {
  const rows = [
    kind === 'stock' && { key: 'graham', label: 'Preço justo de Graham', value: fair.graham, help: '√(22,5 × lucro por ação × valor patrimonial por ação). Só faz sentido para empresas com lucro e patrimônio positivos.' },
    { key: 'bazin', label: 'Preço-teto de Bazin', value: fair.bazin, help: 'Proventos dos últimos 12 meses ÷ 6%: o preço máximo para receber pelo menos 6% ao ano.' },
  ].filter(Boolean) as { key: string; label: string; value?: number; help: string }[]

  return (
    <Card title="Preço justo">
      <ul className="grid gap-3 sm:grid-cols-2">
        {rows.map((r) => {
          const margin = r.value !== undefined && price !== undefined ? marginOfSafety(r.value, price) : undefined
          return (
            <li key={r.key} className="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-100">
              <p className="text-xs text-slate-500">{r.label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{r.value === undefined ? 'Não se aplica' : formatBRL(r.value)}</p>
              {margin !== undefined && (
                <p className={cn('mt-1 text-xs font-medium', margin >= 0 ? 'text-emerald-700' : 'text-red-700')}>
                  {margin >= 0 ? `Cotação ${formatPct(margin, 1)} abaixo` : `Cotação ${formatPct(-margin, 1)} acima`}
                </p>
              )}
              <p className="mt-2 text-xs text-slate-500">{r.help}</p>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs text-slate-500">
        Fórmulas clássicas e simplificadas, calculadas com os números do provedor. Ponto de partida para estudo, não recomendação.{' '}
        <Link to="/calculadoras" className="font-medium text-brand-700 underline-offset-2 hover:underline">Simular com outros números</Link>
      </p>
    </Card>
  )
}

const CHECK_ICON = { true: Check, false: X, undefined: Minus } as const

/** Critérios de longo prazo: o que passa, o que não passa e o que não tem dado. */
export function ChecklistCard({ items }: { items: ChecklistItem[] }) {
  const passed = items.filter((i) => i.ok === true).length
  const known = items.filter((i) => i.ok !== undefined).length
  return (
    <Card title="Checklist de longo prazo" action={<span className="text-sm text-slate-500">{passed} de {plural(known, 'critério', 'critérios')}</span>}>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map((i) => {
          const Icon = CHECK_ICON[String(i.ok) as keyof typeof CHECK_ICON]
          return (
            <li key={i.label} className="flex items-start gap-3 rounded-lg p-2 ring-1 ring-slate-100">
              <span className={cn('mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full',
                i.ok === true ? 'bg-emerald-100 text-emerald-700' : i.ok === false ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-500')}>
                <Icon size={14} aria-hidden />
              </span>
              <span className="text-sm">
                <span className="block font-medium">{i.label}</span>
                <span className="block text-xs text-slate-500">
                  <span className="sr-only">{i.ok === true ? 'Atende. ' : i.ok === false ? 'Não atende. ' : 'Sem dado. '}</span>
                  {i.detail}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs text-slate-500">Critérios populares entre investidores de longo prazo, conferidos automaticamente. Nenhum deles sozinho diz se é hora de comprar.</p>
    </Card>
  )
}

export function CompanyCard({ asset }: { asset: AssetDetail }) {
  const p = asset.profile
  const site = safeHttpUrl(p?.website)
  if (!p) return null
  const place = [p.city, p.state].filter(Boolean).join(' – ')
  return (
    <Card title={asset.kind === 'fii' ? 'Sobre o fundo' : 'Sobre a empresa'}>
      {p.summary && <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{p.summary}</p>}
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {p.sector && <div><dt className="text-xs text-slate-500">Setor</dt><dd>{p.sector}</dd></div>}
        {p.industry && <div><dt className="text-xs text-slate-500">Segmento</dt><dd>{p.industry}</dd></div>}
        {place && <div><dt className="text-xs text-slate-500">Sede</dt><dd>{place}</dd></div>}
        {p.employees !== undefined && <div><dt className="text-xs text-slate-500">Funcionários</dt><dd className="tabular-nums">{formatInteger(p.employees)}</dd></div>}
      </dl>
      {site && (
        <a href={site} target="_blank" rel="noreferrer noopener" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-700 underline-offset-2 hover:underline">
          Site oficial <ExternalLink size={14} aria-hidden /><span className="sr-only">(abre em nova aba)</span>
        </a>
      )}
    </Card>
  )
}

/** Quanto a pessoa tem deste ativo na carteira, pela cotação de agora. */
export function MyPosition({ ticker, price, buyLink, position, loading }: {
  ticker: string; price?: number; buyLink: string; position?: Position; loading: boolean
}) {
  if (loading) return <Card title="Minha posição"><Skeleton className="h-16" /></Card>
  if (!position) {
    return (
      <Card title="Minha posição">
        <p className="text-sm text-slate-500">Você ainda não tem {ticker} na carteira.</p>
        <Link to={buyLink} className="mt-3 inline-block text-sm font-medium text-brand-700 underline-offset-2 hover:underline">Registrar uma compra</Link>
      </Card>
    )
  }
  const value = price !== undefined ? position.quantity * price : undefined
  const result = value !== undefined ? value - position.cost : undefined
  return (
    <Card title="Minha posição" action={<Link to="/investimentos" className="text-sm font-medium text-brand-700 underline-offset-2 hover:underline">Ver carteira</Link>}>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-slate-500">Quantidade</dt><dd className="font-semibold tabular-nums">{formatQuantity(position.quantity)}</dd></div>
        <div><dt className="text-xs text-slate-500">Preço médio</dt><dd className="font-semibold tabular-nums">{formatBRL(position.averagePrice)}</dd></div>
        <div><dt className="text-xs text-slate-500">Valor atual</dt><dd className="font-semibold tabular-nums">{value === undefined ? '—' : formatBRL(value)}</dd></div>
        <div>
          <dt className="text-xs text-slate-500">Resultado</dt>
          <dd className={cn('font-semibold tabular-nums', result === undefined ? '' : result >= 0 ? 'text-emerald-700' : 'text-red-700')}>
            {result === undefined ? '—' : `${result > 0 ? '+' : ''}${formatBRL(result)}`}
            {result !== undefined && position.cost > 0 && <span className="ml-1 text-xs font-medium">({formatPct((result / position.cost) * 100, 1)})</span>}
          </dd>
        </div>
      </dl>
    </Card>
  )
}

/** Preço-alvo: avisa na central de alertas quando a cotação passar do valor (para cima ou para baixo). */
export function PriceAlertCard({ ticker, price }: { ticker: string; price?: number }) {
  const watchlist = useWatchlist()
  const item = watchlist.items.find((w) => w.id === ticker)
  // fica aqui, fora do formulário: salvar muda o alvo, o formulário recomeça (key) e a confirmação não pode sumir junto
  const [status, setStatus] = useState<AlertStatus>('idle')
  return (
    <Card title="Alerta de preço">
      {watchlist.loading ? <Skeleton className="h-16" />
      : watchlist.error ? <MarketError error={watchlist.error} compact />
      // key: o formulário recomeça com o alvo salvo sempre que ele muda (inclusive vindo de outra aba)
      : <PriceAlertForm key={`${item?.direction}:${item?.target}`} ticker={ticker} price={price} item={item} watchlist={watchlist} onStatus={setStatus} />}
      <p role="status" className="mt-2 text-xs text-slate-500">
        {status === 'saved' ? 'Alerta salvo. O aviso aparece no sino de alertas (e como notificação, se você ativou os lembretes).'
          : status === 'removed' ? 'Alerta removido. O ativo continua nos favoritos.'
          : status === 'error' ? <span className="text-red-700">Não foi possível salvar. Tente de novo.</span>
          : 'O ativo entra nos seus favoritos. A cotação é conferida enquanto o Prumo está aberto.'}
      </p>
    </Card>
  )
}

type AlertStatus = 'idle' | 'saved' | 'removed' | 'error'

function PriceAlertForm({ ticker, price, item, watchlist, onStatus: setStatus }: {
  ticker: string; price?: number; item?: WatchItem; watchlist: ReturnType<typeof useWatchlist>; onStatus: (status: AlertStatus) => void
}) {
  const [direction, setDirection] = useState<'above' | 'below'>(item?.direction ?? 'below')
  const [value, setValue] = useState(item?.target !== undefined ? String(item.target) : '')
  const ids = useId()
  const parsed = Number(value.replace(',', '.'))
  const invalid = value.trim() !== '' && !(parsed > 0)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!(parsed > 0)) return
    setStatus('idle')
    watchlist.saveTarget(ticker, Math.round(parsed * 100) / 100, direction).then(() => setStatus('saved'), () => setStatus('error'))
  }
  const clear = () => {
    setStatus('idle')
    watchlist.setTarget(ticker, undefined, undefined).then(() => setStatus('removed'), () => setStatus('error'))
  }

  return (
    <>
      {item?.target !== undefined && item.direction && (
        <p className="mb-3 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800 ring-1 ring-brand-100">
          <BellRing size={16} aria-hidden />
          Avisar quando {item.direction === 'above' ? 'subir acima de' : 'cair abaixo de'} {formatBRL(item.target)}
        </p>
      )}
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2" noValidate>
        <div className="space-y-1">
          <label htmlFor={`${ids}-dir`} className="block text-xs font-medium text-slate-600">Quando a cotação</label>
          <select id={`${ids}-dir`} value={direction} onChange={(e) => setDirection(e.target.value as 'above' | 'below')} className={cn(inputClass, 'w-auto')}>
            <option value="below">cair abaixo de</option>
            <option value="above">subir acima de</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`${ids}-val`} className="block text-xs font-medium text-slate-600">Preço (R$)</label>
          <input
            id={`${ids}-val`} type="number" inputMode="decimal" step="0.01" min={0} value={value}
            onChange={(e) => setValue(e.target.value)} placeholder={price ? price.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0,00'}
            aria-invalid={invalid || undefined} className={cn(inputClass, 'w-32')}
          />
        </div>
        <Button type="submit" disabled={!value.trim() || invalid}>{item?.target !== undefined ? 'Atualizar' : 'Criar alerta'}</Button>
        {item?.target !== undefined && <Button type="button" variant="ghost" onClick={clear}>Remover alerta</Button>}
      </form>
    </>
  )
}
