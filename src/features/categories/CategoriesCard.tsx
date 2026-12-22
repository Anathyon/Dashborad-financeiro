import { zodResolver } from '@hookform/resolvers/zod'
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button, Card, ErrorState, Field, inputClass } from '@/components/ui/primitives'
import type { Category, TransactionType } from '@/db'
import { cn } from '@/lib/cn'
import { BUILT_IN_CATEGORIES } from '@/features/transactions/categories'
import { categorySchema, MAX_CATEGORY_NAME, type CategoryForm } from './schema'
import { useCategories } from './useCategories'

const icon = 'rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600'
const KIND_TITLE: Record<TransactionType, string> = { expense: 'Despesas', income: 'Receitas' }

export function CategoriesCard() {
  const { custom, loading, error, repo } = useCategories()
  /** nome da categoria que o servidor recusou */
  const [failed, setFailed] = useState<string | null>(null)
  const { register, handleSubmit, reset, setFocus, formState: { errors, isSubmitting } } =
    useForm<CategoryForm>({ resolver: zodResolver(categorySchema(custom)), defaultValues: { name: '', kind: 'expense' } })

  // reset() zera as referências dos campos e elas só voltam na próxima renderização: o foco é pedido por um efeito.
  const [focusRequest, setFocusRequest] = useState(0)
  useEffect(() => { if (focusRequest > 0) setFocus('name') }, [focusRequest, setFocus])

  // Escrita otimista (ver TransactionsPage): a categoria aparece na hora, mesmo sem internet.
  const onSubmit = handleSubmit((v) => {
    setFailed(null)
    repo.add({ name: v.name, kind: v.kind }).catch(() => setFailed(v.name))
    reset({ name: '', kind: v.kind })
    setFocusRequest((n) => n + 1)
  })

  return (
    <Card title="Categorias">
      <p className="mb-4 text-sm text-slate-600">
        As categorias padrão não podem ser alteradas. Crie as suas para classificar melhor receitas e despesas;
        arquivar uma categoria tira ela da escolha em novos lançamentos sem mexer nos antigos.
      </p>
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-6">
        <div className="sm:col-span-3">
          <Field label="Nome da categoria" error={errors.name?.message}>
            <input autoComplete="off" maxLength={MAX_CATEGORY_NAME + 10} placeholder="Ex.: Pets, Viagens, Bônus" className={inputClass} {...register('name')} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Tipo da categoria">
            <select className={inputClass} {...register('kind')}>
              <option value="expense">Despesa</option>
              <option value="income">Receita</option>
            </select>
          </Field>
        </div>
        <div className="flex items-end">
          <Button disabled={isSubmitting} className="flex-1">Adicionar categoria</Button>
        </div>
      </form>
      {failed && (
        <div className="mt-3">
          <ErrorState compact title="Não foi possível salvar" hint={`O servidor recusou a categoria "${failed}". Confira o nome e tente de novo.`} />
        </div>
      )}
      {error && <div className="mt-3"><ErrorState error={error} compact /></div>}

      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
        {(['expense', 'income'] as const).map((kind) => {
          const own = custom.filter((c) => c.kind === kind)
          return (
            <section key={kind} aria-label={`Categorias de ${KIND_TITLE[kind].toLowerCase()}`}>
              <h3 className="mb-2 text-sm font-semibold text-slate-700">{KIND_TITLE[kind]}</h3>
              <ul className="mb-3 flex flex-wrap gap-1.5" aria-label={`Padrão de ${KIND_TITLE[kind].toLowerCase()}`}>
                {BUILT_IN_CATEGORIES[kind].map((c) => <li key={c} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">{c}</li>)}
              </ul>
              {loading ? <p className="text-sm text-slate-500">Carregando…</p>
                : own.length === 0 ? <p className="text-sm text-slate-500">Nenhuma categoria sua ainda.</p>
                : (
                  <ul className="divide-y divide-slate-100" aria-label={`Suas categorias de ${KIND_TITLE[kind].toLowerCase()}`}>
                    {own.map((c) => <CategoryRow key={c.id} category={c} repo={repo} />)}
                  </ul>
                )}
            </section>
          )
        })}
      </div>
    </Card>
  )
}

function CategoryRow({ category: c, repo }: { category: Category; repo: ReturnType<typeof useCategories>['repo'] }) {
  return (
    <li className={cn('flex items-center justify-between gap-2 py-1.5', c.archived && 'bg-slate-50')}>
      <span className="min-w-0 break-words text-sm">
        {c.name}
        {c.archived && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">arquivada</span>}
      </span>
      <span className="flex shrink-0 items-center">
        <button type="button" aria-label={`${c.archived ? 'Reativar' : 'Arquivar'} categoria ${c.name}`}
          onClick={() => void repo.update(c.id, { archived: c.archived ? undefined : true })} className={icon}>
          {c.archived ? <ArchiveRestore size={16} aria-hidden /> : <Archive size={16} aria-hidden />}
        </button>
        <button type="button" aria-label={`Excluir categoria ${c.name}`} className={cn(icon, 'hover:bg-red-50 hover:text-red-600')}
          onClick={() => { if (confirm(`Excluir a categoria "${c.name}"? Os lançamentos que já usam esse nome continuam como estão.`)) void repo.remove(c.id) }}>
          <Trash2 size={16} aria-hidden />
        </button>
      </span>
    </li>
  )
}
