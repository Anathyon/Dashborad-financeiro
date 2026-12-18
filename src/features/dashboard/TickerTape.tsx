import { Pause, Play } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useIndicator, useRates } from '@/api/queries'
import { Skeleton } from '@/components/ui/primitives'
import { Change } from '@/features/market/parts'
import { cn } from '@/lib/cn'
import { formatBRL, formatPct } from '@/lib/format'
import { useReducedMotion } from '@/lib/motion'

interface TapeItem { key: string; label: string; value: string; change?: number }

const FX_LABELS: Record<string, string> = { USD: 'Dólar', EUR: 'Euro', BTC: 'Bitcoin' }

/** Cópias do conteúdo na faixa: a animação anda metade da largura, e cada metade precisa cobrir a tela inteira. */
const COPIES = ['a', 'b', 'c', 'd']

function Item({ item }: { item: TapeItem }) {
  return (
    <li className="flex items-center gap-2 whitespace-nowrap text-sm">
      <span className="text-slate-500">{item.label}</span>
      <span className="font-semibold tabular-nums text-slate-900">{item.value}</span>
      {item.change !== undefined && <Change value={item.change} className="text-xs" />}
    </li>
  )
}

/**
 * Faixa de indicadores no topo do painel. Só usa fontes gratuitas e sem cota (Banco Central e AwesomeAPI), então pode
 * aparecer a cada visita. Corre devagar, para com o mouse em cima e tem botão de pausa; com "reduzir movimento"
 * fica parada (e quebra em linhas se não couber).
 */
export function TickerTape() {
  const selic = useIndicator('selic')
  const cdi = useIndicator('cdi')
  const ipca = useIndicator('ipca')
  const rates = useRates()
  const reduced = useReducedMotion()
  const [paused, setPaused] = useState(false)

  const items: TapeItem[] = []
  if (selic.data) items.push({ key: 'selic', label: 'Selic', value: `${formatPct(selic.data.value)} a.a.` })
  if (cdi.data) items.push({ key: 'cdi', label: 'CDI', value: `${formatPct(cdi.data.value)} a.a.` })
  if (ipca.data) items.push({ key: 'ipca', label: 'IPCA', value: `${formatPct(ipca.data.value)} no mês` })
  for (const r of rates.data ?? []) {
    if (!Number.isFinite(r.bid)) continue
    items.push({ key: r.code, label: FX_LABELS[r.code] ?? r.name, value: formatBRL(r.bid), change: Number.isFinite(r.changePct) ? r.changePct / 100 : undefined })
  }

  // Sem nada ainda: esqueleto. Uma fonte lenta (o Banco Central às vezes demora) não segura a outra: o que chegou
  // já aparece, e o resto entra na faixa quando responder.
  if (items.length === 0) return [selic, cdi, ipca, rates].some((q) => q.isPending) ? <Skeleton className="h-11 rounded-xl" /> : null

  const list = (copy: string, hidden = false) => (
    <ul key={copy} aria-hidden={hidden || undefined} className="flex flex-none items-center gap-8 py-2.5 pr-8">
      {items.map((item) => <Item key={item.key} item={item} />)}
    </ul>
  )

  return (
    <section aria-label="Indicadores do mercado" className="flex items-center gap-2 rounded-xl bg-surface pl-4 pr-1 shadow-sm ring-1 ring-slate-200">
      <span className="flex flex-none items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-700">
        <span aria-hidden className="size-1.5 rounded-full bg-brand-600 motion-safe:animate-pulse" />
        Indicadores
      </span>
      {reduced ? (
        // parada: quebra em linhas em vez de rolar de lado (nada fica cortado nem escondido de quem usa teclado)
        <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-x-8 gap-y-1 py-2.5">
          {items.map((item) => <Item key={item.key} item={item} />)}
        </ul>
      ) : (
        <div className="min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,#000_1.5rem,#000_calc(100%-1.5rem),transparent)]">
          <div className="ticker-track flex w-max motion-safe:animate-ticker" style={{ animationPlayState: paused ? 'paused' : undefined }}>
            {COPIES.map((copy, i) => list(copy, i > 0))}
          </div>
        </div>
      )}
      {!reduced && (
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          aria-label={paused ? 'Continuar a faixa de indicadores' : 'Pausar a faixa de indicadores'}
          title={paused ? 'Continuar' : 'Pausar'}
          className="flex-none rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
        </button>
      )}
      <Link to="/mercado" className={cn('hidden flex-none rounded-lg px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50 sm:block', reduced && 'ml-1')}>
        Ver mercado
      </Link>
    </section>
  )
}
