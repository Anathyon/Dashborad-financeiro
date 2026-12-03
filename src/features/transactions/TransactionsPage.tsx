import { zodResolver } from '@hookform/resolvers/zod'
import { format } from 'date-fns'
import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { Button, Card, ErrorState, Field, inputClass, PageHeader, StatCard } from '@/components/ui/primitives'
import type { Transaction } from '@/db'
import { cn } from '@/lib/cn'
import { formatBRL } from '@/lib/format'
import { useUserCollection } from '@/lib/useUserCollection'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './categories'
import { monthKey, totals } from './summary'

const schema = z.object({
  type: z.enum(['income', 'expense']),
  description: z.string().trim().min(2, 'Descreva a transação'),
  amount: z.number({ error: 'Informe o valor' }).positive('O valor deve ser maior que zero'),
  category: z.string().min(1),
  date: z.string().min(1, 'Informe a data'),
})
type Form = z.infer<typeof schema>

const today = () => format(new Date(), 'yyyy-MM-dd')
const empty = (): Form => ({ type: 'expense', description: '', amount: NaN, category: EXPENSE_CATEGORIES[0], date: today() })

export function TransactionsPage() {
  const { items, loading, error, repo } = useUserCollection<Transaction>('transactions', 'date')
  const [month, setMonth] = useState(() => format(new Date(), 'yyyy-MM'))
  const [editing, setEditing] = useState<string | null>(null)
  const [saveError, setSaveError] = useState(false)
  const { register, handleSubmit, control, reset, setValue, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: empty() })

  const type = useWatch({ control, name: 'type' })
  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  const visible = items.filter((t) => monthKey(t.date) === month)
  const sum = totals(visible)

  // Não aguardamos a confirmação do servidor: o Firestore aplica a escrita no cache local na hora
  // (e sincroniza depois, mesmo offline). Esperar travaria o formulário sem internet e apagaria
  // o que o usuário já digitou no próximo lançamento. Falhas reais (ex.: permissão) caem no .catch.
  const onSubmit = handleSubmit((v) => {
    setSaveError(false)
    const write = editing ? repo!.update(editing, v) : repo!.add(v)
    write.catch(() => setSaveError(true))
    setEditing(null)
    reset(empty())
  })

  const startEdit = (t: Transaction) => {
    setEditing(t.id)
    reset({ type: t.type, description: t.description, amount: t.amount, category: t.category, date: t.date })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <section className="space-y-6">
      <PageHeader title="Transações" subtitle="Registre suas receitas e despesas">
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={cn(inputClass, 'w-auto')} aria-label="Mês" />
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Receitas" value={formatBRL(sum.income)} tone="good" />
        <StatCard label="Despesas" value={formatBRL(sum.expense)} tone="bad" />
        <StatCard label="Saldo do mês" value={formatBRL(sum.balance)} tone={sum.balance >= 0 ? 'good' : 'bad'} />
      </div>

      <Card title={editing ? 'Editar transação' : 'Nova transação'}>
        <form onSubmit={onSubmit} className="grid gap-3 md:grid-cols-6">
          <div className="flex gap-2 md:col-span-6">
            {(['expense', 'income'] as const).map((t) => (
              <button type="button" key={t} onClick={() => { setValue('type', t); setValue('category', (t === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES)[0]) }}
                className={cn('rounded-full px-4 py-1.5 text-sm font-medium ring-1', type === t ? (t === 'income' ? 'bg-emerald-600 text-white ring-emerald-600' : 'bg-red-600 text-white ring-red-600') : 'bg-white text-slate-600 ring-slate-300')}>
                {t === 'income' ? 'Receita' : 'Despesa'}
              </button>
            ))}
          </div>
          <div className="md:col-span-2"><Field label="Descrição"><input className={inputClass} {...register('description')} />
            {errors.description && <p className="text-xs text-red-600">{errors.description.message}</p>}</Field></div>
          <Field label="Valor (R$)"><input type="number" step="0.01" className={inputClass} {...register('amount', { valueAsNumber: true })} />
            {errors.amount && <p className="text-xs text-red-600">{errors.amount.message}</p>}</Field>
          <Field label="Categoria"><select className={inputClass} {...register('category')}>{categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Data"><input type="date" className={inputClass} {...register('date')} /></Field>
          <div className="flex items-end gap-2">
            <Button disabled={isSubmitting || !repo}>{editing ? 'Salvar' : 'Adicionar'}</Button>
            {editing && <Button type="button" variant="ghost" onClick={() => { setEditing(null); reset(empty()) }}>Cancelar</Button>}
          </div>
        </form>
        {saveError && <div className="mt-3"><ErrorState error={new Error()} compact>Não foi possível salvar. Seus dados continuam no formulário.</ErrorState></div>}
      </Card>

      <Card title={`Lançamentos de ${month.split('-').reverse().join('/')}`}>
        {error ? <ErrorState error={error} compact /> : loading ? <p className="text-sm text-slate-500">Carregando…</p> : visible.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma transação neste mês.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{t.description}</p>
                  <p className="text-xs text-slate-500">{t.category} · {t.date.split('-').reverse().join('/')}</p>
                </div>
                <div className="flex items-center gap-1">
                  <span className={cn('mr-2 tabular-nums font-semibold', t.type === 'income' ? 'text-emerald-600' : 'text-red-600')}>
                    {t.type === 'income' ? '+' : '−'} {formatBRL(t.amount)}
                  </span>
                  <button aria-label="Editar" onClick={() => startEdit(t)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Pencil size={16} /></button>
                  <button aria-label="Excluir" onClick={() => confirm('Excluir esta transação?') && repo!.remove(t.id)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  )
}
