import { zodResolver } from '@hookform/resolvers/zod'
import { format } from 'date-fns'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { useQuotes } from '@/api/queries'
import { Button, Card, ErrorState, Field, inputClass, PageHeader, StatCard } from '@/components/ui/primitives'
import type { Investment } from '@/db'
import { cn } from '@/lib/cn'
import { formatBRL, formatPct } from '@/lib/format'
import { useUserCollection } from '@/lib/useUserCollection'

const CLASSES = { stock: 'Ação', fii: 'FII', 'fixed-income': 'Renda fixa', crypto: 'Cripto', other: 'Outro' } as const
const QUOTABLE = new Set(['stock', 'fii'])

const schema = z.object({
  ticker: z.string().trim().min(2, 'Informe o ativo').max(12),
  assetClass: z.enum(['stock', 'fii', 'fixed-income', 'crypto', 'other']),
  quantity: z.number({ error: 'Informe a quantidade' }).positive(),
  averagePrice: z.number({ error: 'Informe o preço' }).positive(),
  purchaseDate: z.string().min(1),
})
type Form = z.infer<typeof schema>

export function InvestmentsPage() {
  const { items, loading, error, repo } = useUserCollection<Investment>('investments')
  const quotable = items.filter((i) => QUOTABLE.has(i.assetClass))
  const quotes = useQuotes(quotable.map((i) => i.ticker))
  const quoteOf = (inv: Investment) => {
    const idx = quotable.findIndex((q) => q.id === inv.id)
    return idx >= 0 ? quotes[idx] : undefined
  }

  const [todayIso] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { assetClass: 'stock', purchaseDate: todayIso },
  })
  // Escrita otimista (ver TransactionsPage): não bloqueia o formulário esperando o servidor.
  const [saveError, setSaveError] = useState(false)
  const onSubmit = handleSubmit((v) => {
    setSaveError(false)
    repo!.add({ ...v, ticker: v.ticker.toUpperCase() }).catch(() => setSaveError(true))
    reset({ assetClass: v.assetClass, purchaseDate: v.purchaseDate, ticker: '' })
  })

  const rows = items.map((inv) => {
    const q = quoteOf(inv)
    const cost = inv.quantity * inv.averagePrice
    const price = q?.data?.price
    const value = price !== undefined ? price * inv.quantity : cost
    return { inv, q, cost, value, pl: price !== undefined ? ((value - cost) / cost) * 100 : null }
  })
  const totalCost = rows.reduce((s, r) => s + r.cost, 0)
  const totalValue = rows.reduce((s, r) => s + r.value, 0)
  const failed = quotes.filter((q) => q.isError)

  return (
    <section className="space-y-6">
      <PageHeader title="Investimentos" subtitle="Sua carteira com cotações atualizadas" />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total investido" value={formatBRL(totalCost)} />
        <StatCard label="Valor atual" value={formatBRL(totalValue)} />
        <StatCard label="Resultado" value={formatBRL(totalValue - totalCost)} tone={totalValue >= totalCost ? 'good' : 'bad'}
          hint={totalCost ? formatPct(((totalValue - totalCost) / totalCost) * 100) : undefined} />
      </div>

      {failed.length > 0 && (
        <ErrorState error={failed[0].error} onRetry={() => failed.forEach((q) => q.refetch())} compact>
          <p className="mt-1">Alguns ativos estão sendo exibidos pelo preço de compra.</p>
        </ErrorState>
      )}

      <Card title="Novo investimento">
        <form onSubmit={onSubmit} className="grid gap-3 md:grid-cols-6">
          <Field label="Ativo"><input className={cn(inputClass, 'uppercase')} placeholder="PETR4" {...register('ticker')} />
            {errors.ticker && <p className="text-xs text-red-600">{errors.ticker.message}</p>}</Field>
          <Field label="Tipo"><select className={inputClass} {...register('assetClass')}>
            {Object.entries(CLASSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Quantidade"><input type="number" step="any" className={inputClass} {...register('quantity', { valueAsNumber: true })} /></Field>
          <Field label="Preço médio (R$)"><input type="number" step="0.01" className={inputClass} {...register('averagePrice', { valueAsNumber: true })} /></Field>
          <Field label="Data"><input type="date" className={inputClass} {...register('purchaseDate')} /></Field>
          <div className="flex items-end"><Button disabled={isSubmitting || !repo} className="w-full">Adicionar</Button></div>
        </form>
        {saveError && <div className="mt-3"><ErrorState error={new Error()} compact>Não foi possível salvar o investimento. Tente novamente.</ErrorState></div>}
      </Card>

      <Card title="Carteira">
        {error ? <ErrorState error={error} compact /> : loading ? <p className="text-sm text-slate-500">Carregando…</p> : rows.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhum investimento cadastrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr><th className="py-2">Ativo</th><th>Qtd.</th><th>Preço médio</th><th>Cotação</th><th>Valor</th><th>Resultado</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {rows.map(({ inv, q, value, pl }) => (
                  <tr key={inv.id}>
                    <td className="py-3"><span className="font-semibold">{inv.ticker}</span> <span className="text-xs text-slate-400">{CLASSES[inv.assetClass]}</span></td>
                    <td>{inv.quantity}</td>
                    <td>{formatBRL(inv.averagePrice)}</td>
                    <td>{!q ? '—' : q.isPending ? '…' : q.isError ? <span title="Cotação indisponível" className="text-amber-600">indisp.</span> : formatBRL(q.data.price)}</td>
                    <td>{formatBRL(value)}</td>
                    <td className={cn(pl === null ? 'text-slate-400' : pl >= 0 ? 'text-emerald-600' : 'text-red-600')}>{pl === null ? '—' : formatPct(pl)}</td>
                    <td className="text-right"><button aria-label="Excluir" onClick={() => confirm(`Remover ${inv.ticker}?`) && repo!.remove(inv.id)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
  )
}
