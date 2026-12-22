import { CandlestickChart, Plus, Target, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { BRAND_SURFACE } from '@/components/ui/brand'
import { GridPattern } from '@/components/ui/GridPattern'
import { useAuth } from '@/features/auth/AuthProvider'
import { openQuickAdd } from '@/features/quick/events'
import { formatBRL } from '@/lib/format'
import { firstName, greetingAt, monthMessage, type MonthSummary } from './hero'

const LINKS: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/planejamento', label: 'Planejar', icon: Target },
  { to: '/mercado', label: 'Buscar ativos', icon: CandlestickChart },
]
const secondary = 'inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-sm font-medium text-white ring-1 ring-white/20 transition-colors hover:bg-white/20'

/** Destaque do topo do painel: saudação, a frase do mês, o saldo somado das contas e os atalhos mais usados. */
export function DashboardHero({ now, sum, hasMonthItems, hasAnyItems, accountsTotal, loading }: {
  now: Date
  sum: MonthSummary
  hasMonthItems: boolean
  /** sem nenhum lançamento: o convite para começar já aparece logo abaixo */
  hasAnyItems: boolean
  /** soma das contas ativas em reais; ausente quando não há contas cadastradas */
  accountsTotal?: number
  loading: boolean
}) {
  const { displayName } = useAuth()
  const first = firstName(displayName)
  const date = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <section aria-labelledby="painel-saudacao" className={`${BRAND_SURFACE} rounded-2xl p-5 shadow-sm sm:p-6`}>
      <GridPattern size={28} className="opacity-[0.06]" />
      <div aria-hidden className="absolute -right-20 -top-24 -z-10 size-64 rounded-full bg-emerald-400/20 blur-3xl motion-safe:animate-float" />

      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className="text-sm first-letter:uppercase text-white/75">{date}</p>
          <h2 id="painel-saudacao" className="mt-0.5 text-xl font-bold tracking-tight sm:text-2xl">
            {greetingAt(now.getHours())}{first ? `, ${first}` : ''}
          </h2>
          <p className="mt-1 min-h-5 text-sm text-white/85">{loading ? '' : hasAnyItems ? monthMessage(sum, hasMonthItems) : 'Que bom ter você aqui. Comece pelo primeiro passo logo abaixo.'}</p>
        </div>
        {accountsTotal !== undefined && (
          <div className="sm:text-right">
            <p className="text-xs font-medium uppercase tracking-wider text-white/70">Saldo nas contas</p>
            <p className="text-2xl font-bold tabular-nums sm:text-3xl">{formatBRL(accountsTotal)}</p>
          </div>
        )}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <button
          type="button"
          onClick={() => openQuickAdd()}
          className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-[#065f46] shadow-sm transition-transform hover:bg-[#ecfdf5] motion-safe:hover:-translate-y-px"
        >
          <Plus size={16} aria-hidden /> Novo lançamento
        </button>
        {LINKS.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} className={secondary}><Icon size={16} aria-hidden /> {label}</Link>
        ))}
      </div>
    </section>
  )
}
