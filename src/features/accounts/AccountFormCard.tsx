import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Button, Card, ErrorState, Field, inputClass } from '@/components/ui/primitives'
import { ACCOUNT_KIND_LABELS, type Account } from '@/db'
import { optionalNumber } from '@/lib/forms'
import { CURRENCIES, CURRENCY_LABELS } from '@/lib/money'
import type { Repo } from '@/lib/collection'
import { ACCOUNT_KINDS, accountSchema, type AccountForm } from './schema'

const empty = (): AccountForm => ({ name: '', kind: 'checking', currency: 'BRL', initialBalance: 0 })
const fromAccount = (a: Account): AccountForm => ({
  name: a.name, kind: a.kind, currency: a.currency, initialBalance: a.initialBalance,
  closingDay: a.closingDay, dueDay: a.dueDay, creditLimit: a.creditLimit,
})

/** Criar ou editar uma conta. O pai troca a `key` ao começar/terminar uma edição, o que recomeça o formulário limpo. */
export function AccountFormCard({ repo, editing, autoFocus, onDone }: {
  repo: Repo<Account>; editing: Account | null; autoFocus: boolean; onDone: () => void
}) {
  /** nome da conta cujo salvamento o servidor recusou */
  const [failed, setFailed] = useState<string | null>(null)
  const { register, handleSubmit, control, setFocus, formState: { errors, isSubmitting } } =
    useForm<AccountForm>({ resolver: zodResolver(accountSchema), defaultValues: editing ? fromAccount(editing) : empty() })
  useEffect(() => { if (autoFocus) setFocus('name') }, [autoFocus, setFocus])

  const kind = useWatch({ control, name: 'kind' })
  const currency = useWatch({ control, name: 'currency' })
  const isCard = kind === 'credit-card'

  // Escrita otimista (ver TransactionsPage): não bloqueia o formulário esperando o servidor.
  const onSubmit = handleSubmit((v) => {
    setFailed(null)
    const data = {
      ...v,
      // dias e limite só existem em cartão: ao trocar o tipo, os valores antigos são apagados do documento
      closingDay: isCard ? v.closingDay : undefined,
      dueDay: isCard ? v.dueDay : undefined,
      creditLimit: isCard ? v.creditLimit : undefined,
    }
    const write = editing ? repo.update(editing.id, data) : repo.add(data)
    write.catch(() => setFailed(v.name))
    onDone()
  })

  return (
    <Card title={editing ? 'Editar conta' : 'Nova conta'}>
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-3 md:grid-cols-6">
        <div className="md:col-span-2">
          <Field label="Nome da conta" error={errors.name?.message}>
            <input autoComplete="off" placeholder="Ex.: Itaú, Nubank, Carteira" className={inputClass} {...register('name')} />
          </Field>
        </div>
        <Field label="Tipo de conta">
          <select className={inputClass} {...register('kind')}>
            {ACCOUNT_KINDS.map((k) => <option key={k} value={k}>{ACCOUNT_KIND_LABELS[k]}</option>)}
          </select>
        </Field>
        <Field label="Moeda">
          <select className={inputClass} {...register('currency')}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{CURRENCY_LABELS[c]}</option>)}
          </select>
        </Field>
        <div className="md:col-span-2">
          <Field label={`Saldo inicial (${currency})`} error={errors.initialBalance?.message}
            hint={isCard ? 'Dívida que o cartão já tinha: use um valor negativo' : 'Quanto havia na conta quando você começou a usar o app'}>
            <input type="number" inputMode="decimal" step="0.01" className={inputClass} {...register('initialBalance', { valueAsNumber: true })} />
          </Field>
        </div>
        {isCard && (
          <>
            <Field label="Dia do fechamento" error={errors.closingDay?.message}>
              <input type="number" inputMode="numeric" min={1} max={31} step={1} className={inputClass} {...register('closingDay', { setValueAs: optionalNumber })} />
            </Field>
            <Field label="Dia do vencimento" error={errors.dueDay?.message}>
              <input type="number" inputMode="numeric" min={1} max={31} step={1} className={inputClass} {...register('dueDay', { setValueAs: optionalNumber })} />
            </Field>
            <div className="md:col-span-2">
              <Field label={`Limite do cartão (${currency})`} error={errors.creditLimit?.message}>
                <input type="number" inputMode="decimal" step="0.01" min={0} className={inputClass} {...register('creditLimit', { setValueAs: optionalNumber })} />
              </Field>
            </div>
          </>
        )}
        <div className="flex items-end gap-2 md:col-span-6">
          <Button disabled={isSubmitting} className="flex-1 md:flex-none">{editing ? 'Salvar' : 'Adicionar conta'}</Button>
          {editing && <Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button>}
        </div>
      </form>
      {failed && (
        <div className="mt-3">
          <ErrorState compact title="Não foi possível salvar" hint={`O servidor recusou a conta "${failed}". Confira os dados e tente de novo.`} />
        </div>
      )}
    </Card>
  )
}
