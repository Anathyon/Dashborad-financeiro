import { zodResolver } from '@hookform/resolvers/zod'
import { useController, useForm, useWatch } from 'react-hook-form'
import { useEffect, useState } from 'react'
import { TagInput } from '@/components/ui/TagInput'
import { Button, Card, Chip, ErrorState, Field, inputClass } from '@/components/ui/primitives'
import { activeAccounts } from '@/features/accounts/balances'
import { useCategories } from '@/features/categories/useCategories'
import { categoryOptions, EXPENSE_CATEGORIES } from '@/features/transactions/categories'
import { MAX_TAGS, tagCounts } from '@/features/transactions/tags'
import { FREQUENCY_LABELS, type Account, type Recurring, type Transaction } from '@/db'
import type { Repo } from '@/lib/collection'
import { todayIso } from '@/lib/dates'
import { optionalText } from '@/lib/forms'
import { CURRENCY_LABELS } from '@/lib/money'
import { FREQUENCIES, recurringSchema, type RecurringForm as FormValues } from './schema'

const empty = (): FormValues => ({
  type: 'expense', description: '', amount: NaN, category: EXPENSE_CATEGORIES[0], accountId: undefined, tags: [],
  frequency: 'monthly', startDate: todayIso(), endDate: undefined,
})
const fromRule = (r: Recurring): FormValues => ({
  type: r.type, description: r.description, amount: r.amount, category: r.category, accountId: r.accountId, tags: r.tags ?? [],
  frequency: r.frequency, startDate: r.startDate, endDate: r.endDate,
})

/** Criar ou editar uma recorrência. O pai troca a `key` ao começar/terminar uma edição, o que recomeça o formulário limpo. */
export function RecurringForm({ repo, editing, accounts, transactions, autoFocus, onDone }: {
  repo: Repo<Recurring>; editing: Recurring | null; accounts: Account[]; transactions: Transaction[]; autoFocus: boolean; onDone: () => void
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const { custom } = useCategories()
  const { register, handleSubmit, control, setValue, setFocus, formState: { errors, isSubmitting } } =
    useForm<FormValues>({ resolver: zodResolver(recurringSchema), defaultValues: editing ? fromRule(editing) : empty() })
  useEffect(() => { if (autoFocus) setFocus('description') }, [autoFocus, setFocus])

  const type = useWatch({ control, name: 'type' })
  const accountId = useWatch({ control, name: 'accountId' })
  const { field: tagsField } = useController({ control, name: 'tags' })
  const accountChoices = activeAccounts(accounts)
  const currency = accounts.find((a) => a.id === accountId)?.currency ?? 'BRL'
  const categories = categoryOptions(type, custom, editing?.type === type ? editing.category : undefined)
  // depois que a recorrência começou a lançar, mudar a data de início bagunçaria o que já foi criado
  const startLocked = editing?.generatedThrough !== undefined

  // Escrita otimista (ver TransactionsPage): a recorrência aparece na hora e os lançamentos dela são criados em seguida.
  const onSubmit = handleSubmit((v) => {
    setFailed(null)
    const data = { ...v, tags: v.tags?.length ? v.tags : undefined }
    const write = editing ? repo.update(editing.id, data) : repo.add(data)
    write.catch(() => setFailed(v.description))
    onDone()
  })

  return (
    <Card title={editing ? 'Editar recorrência' : 'Nova recorrência'}>
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-3 md:grid-cols-6">
        <div className="flex gap-2 md:col-span-6">
          {(['expense', 'income'] as const).map((t) => (
            <Chip key={t} active={type === t}
              activeClassName={t === 'income' ? 'bg-positive text-white ring-positive' : 'bg-negative text-white ring-negative'}
              onClick={() => { setValue('type', t); setValue('category', categoryOptions(t, custom)[0] ?? '') }}>
              {t === 'income' ? 'Receita' : 'Despesa'}
            </Chip>
          ))}
        </div>
        <div className="md:col-span-2">
          <Field label="Descrição" error={errors.description?.message}>
            <input autoComplete="off" placeholder="Ex.: Aluguel, Salário, Netflix" className={inputClass} {...register('description')} />
          </Field>
        </div>
        <Field label={`Valor (${currency === 'BRL' ? 'R$' : CURRENCY_LABELS[currency].replace(/^.*\((.*)\)$/, '$1')})`} error={errors.amount?.message}>
          <input type="number" inputMode="decimal" step="0.01" className={inputClass} {...register('amount', { valueAsNumber: true })} />
        </Field>
        <Field label="Categoria" error={errors.category?.message}>
          <select className={inputClass} {...register('category')}>{categories.map((c) => <option key={c}>{c}</option>)}</select>
        </Field>
        <Field label="Frequência">
          <select className={inputClass} {...register('frequency')}>
            {FREQUENCIES.map((f) => <option key={f} value={f}>{FREQUENCY_LABELS[f]}</option>)}
          </select>
        </Field>
        {accounts.length > 0 && (
          <Field label="Conta">
            <select className={inputClass} {...register('accountId', { setValueAs: optionalText })}>
              <option value="">Sem conta</option>
              {accountChoices.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              {editing?.accountId && !accountChoices.some((a) => a.id === editing.accountId) && (
                <option value={editing.accountId}>{accounts.find((a) => a.id === editing.accountId)?.name ?? 'Conta removida'}</option>
              )}
            </select>
          </Field>
        )}
        <div className="md:col-span-2">
          <Field label="Primeira data" error={errors.startDate?.message}
            hint={startLocked ? 'A data de início não muda depois que a recorrência começa a lançar' : 'Pode ser no passado: os lançamentos atrasados são criados de uma vez'}>
            <input type="date" disabled={startLocked} className={inputClass} {...register('startDate')} />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Termina em (opcional)" error={errors.endDate?.message} hint="Sem data, repete para sempre">
            <input type="date" className={inputClass} {...register('endDate', { setValueAs: optionalText })} />
          </Field>
        </div>
        <div className="md:col-span-4">
          <Field label="Tags (opcional)">
            {(a11y) => (
              <TagInput id={a11y.id} aria-describedby={a11y['aria-describedby']} value={tagsField.value ?? []} onChange={tagsField.onChange}
                suggestions={tagCounts(transactions).map((t) => t.tag)} max={MAX_TAGS} />
            )}
          </Field>
        </div>
        <div className="flex items-end gap-2 md:col-span-2">
          <Button disabled={isSubmitting} className="flex-1 md:flex-none">{editing ? 'Salvar' : 'Adicionar recorrência'}</Button>
          {editing && <Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button>}
        </div>
      </form>
      {failed && (
        <div className="mt-3">
          <ErrorState compact title="Não foi possível salvar" hint={`O servidor recusou a recorrência "${failed}". Confira os dados e tente de novo.`} />
        </div>
      )}
    </Card>
  )
}
