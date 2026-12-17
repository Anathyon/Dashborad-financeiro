import { ExternalLink } from 'lucide-react'
import { Card, ErrorState } from '@/components/ui/primitives'
import { ASSET_CLASS_LABELS, type Investment } from '@/db'
import { buildPositions } from '@/features/investments/positions'
import { useCollection } from '@/lib/useCollection'
import { reportLinksFor } from './links'

/** Links para as fontes oficiais (RI, CVM, B3...) de cada ativo da carteira. */
export function AssetSources() {
  const { items, loading, error } = useCollection<Investment>('investments')
  // um card por ativo, mesmo com várias compras do mesmo código
  const positions = buildPositions(items)

  if (error) return <ErrorState error={error} compact />
  if (loading) return <p className="text-slate-500">Carregando…</p>
  if (positions.length === 0) {
    return (
      <p className="rounded-xl bg-surface p-6 text-slate-500 ring-1 ring-slate-200">
        Cadastre investimentos para ver os links de acompanhamento dos seus ativos.
      </p>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {positions.map((p) => (
        <Card key={p.key} title={p.ticker} action={<span className="text-xs text-slate-500">{ASSET_CLASS_LABELS[p.assetClass]}</span>}>
          <ul className="space-y-2">
            {reportLinksFor(p.ticker, p.assetClass).map((l) => (
              <li key={l.label}>
                <a href={l.url} target="_blank" rel="noopener noreferrer"
                   className="group flex items-start justify-between gap-3 rounded-lg p-2 hover:bg-slate-50">
                  <span>
                    <span className="block text-sm font-medium text-brand-700">{l.label}</span>
                    <span className="block text-xs text-slate-500">{l.description}</span>
                  </span>
                  <ExternalLink size={16} className="mt-0.5 shrink-0 text-slate-500 group-hover:text-brand-600" aria-hidden />
                  <span className="sr-only">(abre em nova aba)</span>
                </a>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  )
}
