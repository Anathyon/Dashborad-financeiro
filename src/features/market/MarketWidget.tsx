import { useIndicator, useRates } from '@/api/queries'
import { Card, ErrorState, Skeleton } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { formatBRL, formatPct } from '@/lib/format'

function Row({ label, value, delta, sub }: { label: string; value: string; delta?: number; sub?: string }) {
  return (
    <li className="flex items-center justify-between py-2 text-sm">
      <span>{label}{sub && <span className="ml-2 text-xs text-slate-500">{sub}</span>}</span>
      <span className="tabular-nums">
        <strong>{value}</strong>
        {delta !== undefined && <span className={cn('ml-2 text-xs', delta >= 0 ? 'text-emerald-700' : 'text-red-600')}>{delta >= 0 ? '+' : ''}{formatPct(delta)}</span>}
      </span>
    </li>
  )
}

const rowsSkeleton = <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-5" />)}</div>

export function MarketWidget() {
  const selic = useIndicator('selic')
  const cdi = useIndicator('cdi')
  const ipca = useIndicator('ipca')
  const rates = useRates()

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card title="Indicadores do Banco Central">
        {/* com o último valor salvo, uma falha ao atualizar não esconde o valor (a data mostra de quando ele é) */}
        {[selic, cdi, ipca].every((q) => q.isError && !q.data) ? (
          <ErrorState error={selic.error} onRetry={() => [selic, cdi, ipca].forEach((q) => q.refetch())} compact />
        ) : (
          <ul className="divide-y divide-slate-100">
            {[
              { q: selic, label: 'Selic meta', fmt: (v: number) => `${formatPct(v)} a.a.` },
              { q: cdi, label: 'CDI', fmt: (v: number) => `${formatPct(v)} a.a.` },
              { q: ipca, label: 'IPCA', fmt: (v: number) => `${formatPct(v)} no mês` },
            ].map(({ q, label, fmt }) =>
              q.data ? <Row key={label} label={label} value={fmt(q.data.value)} sub={q.data.date} />
              : q.isPending ? <li key={label} className="py-2"><Skeleton className="h-5" /></li>
              : <Row key={label} label={label} value="indisponível" />)}
          </ul>
        )}
      </Card>

      <Card title="Câmbio e cripto">
        {rates.isPending ? rowsSkeleton : rates.isError ? (
          <ErrorState error={rates.error} onRetry={() => rates.refetch()} compact />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rates.data.map((r) => <Row key={r.code} label={r.name} value={formatBRL(r.bid)} delta={r.changePct} />)}
          </ul>
        )}
      </Card>
    </div>
  )
}
