import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, CheckCircle2, Pencil, Trash2, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { ProgressBar, type ProgressTone } from '@/components/ui/ProgressBar'
import { Button, Card, ErrorState, Field, inputClass } from '@/components/ui/primitives'
import type { Budget, Category } from '@/db'
import { categoryOptions } from '@/features/transactions/categories'
import type { Repo } from '@/lib/collection'
import { cn } from '@/lib/cn'
import { formatMoney } from '@/lib/money'
import { type BudgetRow, budgetTotals } from './budgets'
import { budgetSchema, type BudgetForm } from './schema'

const icon = 'rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600'
const TONE: Record<BudgetRow['level'], ProgressTone> = { ok: 'ok', warning: 'warning', over: 'over' }

/** O estado do orçamento em texto + ícone (a cor da barra é só reforço). */
export function BudgetStatus({ row }: { row: BudgetRow }) {
  if (row.level === 'over') {
    return <p className="mt-1 flex items-center gap-1 text-xs font-medium text-red-700"><XCircle size={14} aria-hidden />Estourou em {formatMoney(-row.remaining)}</p>
  }
  if (row.level === 'warning') {
    return <p className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-700"><AlertTriangle size={14} aria-hidden />Atenção: restam {formatMoney(row.remaining)}</p>
  }
  return <p className="mt-1 flex items-center gap-1 text-xs text-slate-600"><CheckCircle2 size={14} aria-hidden />Restam {formatMoney(row.remaining)}</p>
}

export function BudgetBar({ row }: { row: BudgetRow }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-medium">{row.budget.category}</span>
        <span className="shrink-0 tabular-nums">{formatMoney(row.spent)} de {formatMoney(row.budget.limit)} <span className="text-xs text-slate-500">({Math.round(row.ratio * 100)}%)</span></span>
      </div>
      <ProgressBar className="mt-1.5" ratio={row.ratio} tone={TONE[row.level]} label={`Orçamento de ${row.budget.category}`} />
      <BudgetStatus row={row} />
    </>
  )
}

const empty = (category = ''): BudgetForm => ({ category, limit: NaN })

/** Orçamentos do mês: um limite por categoria, com barra de progresso e aviso a partir de 80%. */
export function BudgetsCard({ budgets, rows, unbudgeted, custom, repo, loading, monthTitle }: {
  budgets: Budget[]
  rows: BudgetRow[]
  unbudgeted: { category: string; spent: number }[]
  custom: Category[]
  repo: Repo<Budget>
  loading: boolean
  monthTitle: string
}) {
  const [editing, setEditing] = useState<Budget | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const { register, handleSubmit, reset, setFocus, formState: { errors, isSubmitting } } =
    useForm<BudgetForm>({ resolver: zodResolver(budgetSchema), defaultValues: empty() })

  // categorias que ainda não têm orçamento (na edição, a categoria do próprio orçamento continua disponível). As que
  // têm gasto no mês entram mesmo arquivadas ou apagadas: o "Definir limite" da lista abaixo preenche com elas.
  const choices = useMemo(() => {
    const taken = new Set(budgets.filter((b) => b.id !== editing?.id).map((b) => b.category))
    const options = categoryOptions('expense', custom, editing?.category)
    const spentElsewhere = unbudgeted.map((u) => u.category).filter((c) => !options.includes(c))
    return [...options, ...spentElsewhere].filter((c) => !taken.has(c))
  }, [budgets, custom, editing, unbudgeted])

  // reset() zera as referências dos campos; o foco só funciona na renderização seguinte
  const [focusRequest, setFocusRequest] = useState(0)
  useEffect(() => { if (focusRequest > 0) setFocus('limit') }, [focusRequest, setFocus])

  const totals = budgetTotals(rows)

  const onSubmit = handleSubmit((v) => {
    setFailed(null)
    const write = editing ? repo.update(editing.id, { limit: v.limit }) : repo.add(v)
    write.catch(() => setFailed(v.category))
    setEditing(null)
    reset(empty(choices.find((c) => c !== v.category) ?? ''))
  })

  const startEdit = (b: Budget) => { setEditing(b); reset({ category: b.category, limit: b.limit }); setFocusRequest((n) => n + 1) }
  const prefill = (category: string) => { setEditing(null); reset(empty(category)); setFocusRequest((n) => n + 1) }

  return (
    <Card title={`Orçamento de ${monthTitle}`}>
      {rows.length > 0 && (
        <p className="mb-4 text-sm text-slate-600">Gasto nas categorias orçadas: <strong className="tabular-nums">{formatMoney(totals.spent)}</strong> de <strong className="tabular-nums">{formatMoney(totals.limit)}</strong></p>
      )}
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-6">
        <div className="sm:col-span-3">
          {editing ? (
            // a categoria de um orçamento existente não muda (para outra categoria, crie um novo orçamento)
            <Field label="Categoria do orçamento"><input readOnly value={editing.category} className={cn(inputClass, 'bg-slate-50 text-slate-600')} /></Field>
          ) : (
            <Field label="Categoria do orçamento" error={errors.category?.message}>
              <select className={inputClass} {...register('category')}>
                <option value="">Escolha…</option>
                {choices.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          )}
        </div>
        <div className="sm:col-span-2">
          <Field label="Limite mensal (R$)" error={errors.limit?.message}>
            <input type="number" inputMode="decimal" step="0.01" className={inputClass} {...register('limit', { valueAsNumber: true })} />
          </Field>
        </div>
        <div className="flex items-end gap-2">
          <Button disabled={isSubmitting} className="flex-1">{editing ? 'Salvar limite' : 'Definir orçamento'}</Button>
          {editing && <Button type="button" variant="ghost" onClick={() => { setEditing(null); reset(empty()) }}>Cancelar</Button>}
        </div>
      </form>
      {failed && <div className="mt-3"><ErrorState compact title="Não foi possível salvar" hint={`O servidor recusou o orçamento de "${failed}". Confira o valor e tente de novo.`} /></div>}

      <div className="mt-6">
        {loading ? <p className="text-sm text-slate-500">Carregando…</p> : rows.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhum orçamento ainda. Escolha uma categoria e um limite mensal acima: a barra mostra quanto do limite já foi gasto e avisa a partir de 80%.</p>
        ) : (
          <ul className="space-y-5" aria-label="Orçamentos do mês">
            {rows.map((r) => (
              <li key={r.budget.id} className="flex items-start gap-2">
                <div className="min-w-0 flex-1"><BudgetBar row={r} /></div>
                <div className="flex shrink-0 items-center">
                  <button type="button" aria-label={`Editar orçamento de ${r.budget.category}`} onClick={() => startEdit(r.budget)} className={icon}><Pencil size={16} aria-hidden /></button>
                  <button type="button" aria-label={`Excluir orçamento de ${r.budget.category}`} className={cn(icon, 'hover:bg-red-50 hover:text-red-600')}
                    onClick={() => { if (confirm(`Excluir o orçamento de "${r.budget.category}"?`)) void repo.remove(r.budget.id) }}><Trash2 size={16} aria-hidden /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {unbudgeted.length > 0 && (
        <div className="mt-6 border-t border-slate-100 pt-4">
          <h3 className="mb-2 text-sm font-semibold text-slate-700">Gastos sem orçamento neste mês</h3>
          <ul className="divide-y divide-slate-100">
            {unbudgeted.map((u) => (
              <li key={u.category} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                <span className="min-w-0 truncate">{u.category} <span className="tabular-nums text-slate-500">· {formatMoney(u.spent)}</span></span>
                <Button type="button" variant="ghost" className="px-3 py-1 text-xs" aria-label={`Definir orçamento para ${u.category}`} onClick={() => prefill(u.category)}>Definir limite</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}
