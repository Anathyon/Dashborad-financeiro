import { ArrowDown, ArrowUp, Minus, Star } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ErrorState } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { formatPct } from '@/lib/format'
import { HttpError } from '@/lib/http'
import { useWatchlist, normalizeTicker } from './useMarket'

/** Variação com ícone e sinal (o sentido nunca vem só da cor). `value`: fração. */
export function Change({ value, className, size = 'sm' }: { value: number | undefined; className?: string; size?: 'sm' | 'lg' }) {
  if (value === undefined || !Number.isFinite(value)) return <span className={cn('text-slate-500', className)}>—</span>
  const flat = Math.abs(value) < 0.00005
  const Icon = flat ? Minus : value > 0 ? ArrowUp : ArrowDown
  return (
    <span className={cn('inline-flex items-center gap-0.5 font-medium tabular-nums', flat ? 'text-slate-500' : value > 0 ? 'text-emerald-700' : 'text-red-700', className)}>
      <Icon size={size === 'lg' ? 16 : 12} aria-hidden />
      {flat ? '0,00%' : `${value > 0 ? '+' : ''}${formatPct(value * 100)}`}
    </span>
  )
}

/** Erro das consultas de mercado: o 403 do proxy aqui quer dizer que o plano de dados não cobre o pedido. */
export function MarketError({ error, onRetry, compact, what = 'esses dados' }: { error: unknown; onRetry?: () => void; compact?: boolean; what?: string }) {
  if (error instanceof HttpError && error.status === 403) {
    return <ErrorState error={error} compact={compact} title={`O plano de dados atual não cobre ${what}`} hint="Os demais dados da página continuam disponíveis." />
  }
  if (error instanceof HttpError && error.status === 404) {
    return <ErrorState error={error} compact={compact} title="Ativo não encontrado" hint="Confira o código (ex.: PETR4, ITUB4, HGLG11). Ativos que deixaram a Bolsa podem não ter dados." />
  }
  return <ErrorState error={error} compact={compact} onRetry={onRetry} />
}

/** Estrela de favorito. O nome acessível diz o que o clique faz; aria-pressed diz o estado. */
export function FavoriteButton({ ticker, className, withLabel }: { ticker: string; className?: string; withLabel?: boolean }) {
  const watchlist = useWatchlist()
  const [error, setError] = useState(false)
  const active = watchlist.isFavorite(ticker)
  const toggle = () => {
    setError(false)
    // o alerta de preço mora no favorito: tirar a estrela apaga o alerta junto
    const alert = active ? watchlist.items.find((w) => w.id === normalizeTicker(ticker))?.target : undefined
    if (alert !== undefined && !confirm(`Remover ${ticker} dos favoritos? O alerta de preço dele também será apagado.`)) return
    const op = active ? watchlist.remove(ticker) : watchlist.add(ticker)
    op.catch(() => setError(true))
  }
  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        onClick={toggle}
        disabled={watchlist.loading}
        aria-pressed={active}
        aria-label={withLabel ? undefined : active ? `Remover ${ticker} dos favoritos` : `Adicionar ${ticker} aos favoritos`}
        title={active ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-lg p-2 text-sm font-medium transition hover:bg-slate-100 disabled:opacity-50',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
          active ? 'text-amber-600' : 'text-slate-500',
          withLabel && 'px-3 ring-1 ring-slate-300',
          className,
        )}
      >
        <Star size={18} aria-hidden className={cn('transition-transform motion-reduce:transition-none', active && 'scale-110 fill-current')} />
        {withLabel && (active ? 'Favorito' : 'Favoritar')}
      </button>
      {error && <span role="alert" className="text-xs text-red-700">Não foi possível salvar. Tente de novo.</span>}
    </span>
  )
}

/** Linha "rótulo: valor" com explicação opcional (title + texto para leitor de tela). */
export function Metric({ label, value, help, children }: { label: string; value: ReactNode; help?: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2.5 ring-1 ring-slate-100">
      <dt className="flex flex-wrap items-center gap-1 text-xs text-slate-500">
        {label}
        {help && <InfoTip text={help} label={label} />}
      </dt>
      <dd className="mt-0.5 font-semibold tabular-nums">{value}</dd>
      {children}
    </div>
  )
}

/**
 * Explicação de um indicador: botão que abre o texto logo abaixo (funciona no toque e no teclado, ao contrário
 * de um tooltip só de mouse).
 */
export function InfoTip({ text, label }: { text: string; label: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`O que é ${label}?`}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex size-4 items-center justify-center rounded-full text-[10px] font-bold text-slate-500 ring-1 ring-slate-300 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-brand-600"
      >
        ?
      </button>
      {open && <span className="block basis-full text-xs font-normal text-slate-600">{text}</span>}
    </>
  )
}
