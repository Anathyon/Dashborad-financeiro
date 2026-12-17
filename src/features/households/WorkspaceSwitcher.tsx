import { Home, Users, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { cn } from '@/lib/cn'

/** Troca entre a área pessoal e as casas compartilhadas (só aparece para quem participa de alguma casa). */
export function WorkspaceSwitcher({ className }: { className?: string }) {
  const { households, current, switchTo } = useWorkspace()
  if (households.length === 0) return null
  return (
    <label className={cn('block text-xs font-medium text-slate-500', className)}>
      Área
      <select
        value={current?.id ?? ''}
        onChange={(e) => switchTo(e.target.value || null)}
        className="mt-1 w-full rounded-lg border border-slate-300 bg-surface px-2 py-1.5 text-sm text-slate-900"
      >
        <option value="">Pessoal</option>
        {households.map((h) => <option key={h.id} value={h.id}>Casa: {h.name}</option>)}
      </select>
    </label>
  )
}

/** Faixa no topo das páginas: deixa claro que os dados são da casa, e mostra o aviso de quem saiu sem querer. */
export function WorkspaceBanner() {
  const { current, notice, dismissNotice } = useWorkspace()
  if (notice) {
    return (
      <div role="status" className="mb-4 flex items-start gap-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200 print:hidden">
        <p className="flex-1">{notice}</p>
        <button type="button" onClick={dismissNotice} aria-label="Fechar aviso" className="rounded p-1 hover:bg-amber-100"><X size={14} aria-hidden /></button>
      </div>
    )
  }
  if (!current) return null
  return (
    <p className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700 print:hidden">
      <Home size={16} aria-hidden />
      <span>Casa compartilhada: <strong>{current.name}</strong>. Investimentos continuam pessoais.</span>
      <Link to="/configuracoes#casa" className="ml-auto inline-flex items-center gap-1 underline"><Users size={14} aria-hidden /> Membros</Link>
    </p>
  )
}
