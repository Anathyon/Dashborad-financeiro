import { ExternalLink } from 'lucide-react'
import type { Investment } from '@/db'
import { useUserCollection } from '@/lib/useUserCollection'
import { reportLinksFor } from './links'

export function ReportsPage() {
  const { items, loading } = useUserCollection<Investment>('investments')

  return (
    <section className="space-y-6">
      <header>
        <h2 className="text-2xl font-semibold">Relatórios gerenciais</h2>
        <p className="text-sm text-slate-500">Acompanhe de perto as fontes oficiais de cada ativo da sua carteira.</p>
      </header>

      {loading ? <p className="text-slate-500">Carregando…</p> : items.length === 0 ? (
        <p className="rounded-xl bg-white p-6 text-slate-500 ring-1 ring-slate-200">
          Cadastre investimentos para ver os links de acompanhamento dos seus ativos.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((inv) => (
            <article key={inv.id} className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
              <h3 className="font-semibold">{inv.ticker.toUpperCase()}</h3>
              <ul className="mt-3 space-y-2">
                {reportLinksFor(inv.ticker, inv.assetClass).map((l) => (
                  <li key={l.label}>
                    <a href={l.url} target="_blank" rel="noopener noreferrer"
                       className="group flex items-start justify-between gap-3 rounded-lg p-2 hover:bg-slate-50">
                      <span>
                        <span className="block text-sm font-medium text-brand-700">{l.label}</span>
                        <span className="block text-xs text-slate-500">{l.description}</span>
                      </span>
                      <ExternalLink size={16} className="mt-0.5 shrink-0 text-slate-400 group-hover:text-brand-600" />
                    </a>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
