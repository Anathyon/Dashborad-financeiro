import { zodResolver } from '@hookform/resolvers/zod'
import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { Button, Card, ErrorState, Field, inputClass } from '@/components/ui/primitives'
import type { TransactionType } from '@/db'
import { useCategories } from '@/features/categories/useCategories'
import { categoryOptions } from '@/features/transactions/categories'
import { cn } from '@/lib/cn'
import { importRuleSchema, MAX_PATTERN, type ImportRuleForm } from './schema'
import { useImportRules } from './useImportRules'

const icon = 'rounded p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-brand-600'
const TYPE_LABEL: Record<TransactionType, string> = { expense: 'despesa', income: 'receita' }

/** Configurações → regras que a importação de extratos aplica antes das sugestões automáticas. */
export function ImportRulesCard() {
  const { rules, loading, error, repo } = useImportRules()
  const { custom } = useCategories()
  const [failed, setFailed] = useState<string | null>(null)
  const first = (type: TransactionType) => categoryOptions(type, custom)[0] ?? ''
  const { register, handleSubmit, reset, setValue, setFocus, control, formState: { errors, isSubmitting } } = useForm<ImportRuleForm>({
    resolver: zodResolver(importRuleSchema(rules)),
    defaultValues: { pattern: '', type: 'expense', category: first('expense') },
  })
  const type = useWatch({ control, name: 'type' })

  // o foco volta ao trecho depois do reset (ver CategoriesCard: só funciona na renderização seguinte)
  const [focusRequest, setFocusRequest] = useState(0)
  useEffect(() => { if (focusRequest > 0) setFocus('pattern') }, [focusRequest, setFocus])

  const onSubmit = handleSubmit((v) => {
    setFailed(null)
    repo.add({ pattern: v.pattern, type: v.type, category: v.category }).catch(() => setFailed(v.pattern))
    reset({ pattern: '', type: v.type, category: v.category })
    setFocusRequest((n) => n + 1)
  })

  return (
    <Card title="Regras de categorização">
      <p className="mb-4 text-sm text-slate-600">
        Na <Link to="/importar" className="font-medium text-brand-700 hover:underline">importação de extratos</Link>, o lançamento cuja
        descrição contém o trecho recebe a categoria da regra (sem diferenciar maiúsculas nem acentos). As regras valem antes das
        sugestões automáticas; as categorias que você escolhe na importação também são lembradas para o mesmo estabelecimento.
      </p>
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-6">
        <div className="sm:col-span-2">
          <Field label="Quando a descrição contiver" error={errors.pattern?.message}>
            <input autoComplete="off" maxLength={MAX_PATTERN + 10} placeholder="Ex.: uber, ifood, aluguel" className={inputClass} {...register('pattern')} />
          </Field>
        </div>
        <Field label="Tipo da regra">
          <select className={inputClass} {...register('type', { onChange: (e: { target: { value: TransactionType } }) => setValue('category', first(e.target.value)) })}>
            <option value="expense">Despesa</option>
            <option value="income">Receita</option>
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Usar a categoria" error={errors.category?.message}>
            <select className={inputClass} {...register('category')}>
              {categoryOptions(type, custom).map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <div className="flex items-end">
          <Button disabled={isSubmitting} className="flex-1">Adicionar regra</Button>
        </div>
      </form>
      {failed && (
        <div className="mt-3">
          <ErrorState compact title="Não foi possível salvar" hint={`O servidor recusou a regra "${failed}". Confira os dados e tente de novo.`} />
        </div>
      )}
      {error && <div className="mt-3"><ErrorState error={error} compact /></div>}

      <div className="mt-6">
        {loading ? <p className="text-sm text-slate-500">Carregando…</p>
          : rules.length === 0 ? <p className="text-sm text-slate-500">Nenhuma regra ainda. Exemplo: tudo que contém “uber” vai para Transporte.</p>
          : (
            <ul className="divide-y divide-slate-100" aria-label="Suas regras de categorização">
              {rules.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="min-w-0 break-words text-sm">
                    “{r.pattern}” → <strong className="font-medium">{r.category}</strong>
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{TYPE_LABEL[r.type]}</span>
                  </span>
                  <button type="button" aria-label={`Excluir regra ${r.pattern} (${TYPE_LABEL[r.type]})`} className={cn(icon, 'shrink-0')}
                    onClick={() => { if (confirm(`Excluir a regra "${r.pattern}" → ${r.category}?`)) void repo.remove(r.id) }}>
                    <Trash2 size={16} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>
    </Card>
  )
}
