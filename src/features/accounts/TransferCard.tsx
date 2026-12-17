import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Button, Card, ErrorState, Field, inputClass } from '@/components/ui/primitives'
import type { Account, Transfer } from '@/db'
import { brDate, todayIso } from '@/lib/dates'
import { optionalNumber, optionalText } from '@/lib/forms'
import { formatMoney } from '@/lib/money'
import { useCollection } from '@/lib/useCollection'
import { activeAccounts } from './balances'
import { transferSchema, type TransferForm } from './schema'

export interface TransferPrefill {
  fromAccountId: string
  toAccountId: string
  amount: number
  description: string
}

const icon = 'rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600'

/** Transferir entre contas (e pagar fatura de cartão). O pai troca a `key` para recomeçar o formulário já preenchido. */
export function TransferCard({ accounts, byId, transfers, prefill }: {
  accounts: Account[]; byId: Map<string, Account>; transfers: Transfer[]; prefill: TransferPrefill | null
}) {
  const { repo } = useCollection<Transfer>('transfers', 'date')
  const [failed, setFailed] = useState(false)
  const options = activeAccounts(accounts)
  const schema = useMemo(() => transferSchema((id) => byId.get(id)?.currency), [byId])
  const { register, handleSubmit, control, reset, formState: { errors, isSubmitting } } = useForm<TransferForm>({
    resolver: zodResolver(schema),
    defaultValues: {
      fromAccountId: prefill?.fromAccountId ?? '', toAccountId: prefill?.toAccountId ?? '',
      amount: prefill?.amount ?? NaN, date: todayIso(), description: prefill?.description ?? '',
    },
  })

  const from = byId.get(useWatch({ control, name: 'fromAccountId' }))
  const to = byId.get(useWatch({ control, name: 'toAccountId' }))
  const crossCurrency = from !== undefined && to !== undefined && from.currency !== to.currency

  const onSubmit = handleSubmit((v) => {
    setFailed(false)
    repo.add({ ...v, toAmount: crossCurrency ? v.toAmount : undefined, description: optionalText(v.description)?.trim() }).catch(() => setFailed(true))
    reset({ fromAccountId: v.fromAccountId, toAccountId: v.toAccountId, amount: NaN, date: v.date, description: '' })
  })

  if (accounts.length < 2) {
    return (
      <Card title="Transferir entre contas">
        <p className="text-sm text-slate-500">Cadastre ao menos duas contas para registrar transferências e pagamentos de fatura.</p>
      </Card>
    )
  }

  return (
    <Card title="Transferir entre contas">
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-3 md:grid-cols-6">
        <div className="md:col-span-2">
          <Field label="De" error={errors.fromAccountId?.message}>
            <select className={inputClass} {...register('fromAccountId')}>
              <option value="">Escolha…</option>
              {options.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Para" error={errors.toAccountId?.message}>
            <select className={inputClass} {...register('toAccountId')}>
              <option value="">Escolha…</option>
              {options.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label={`Valor (${from?.currency ?? 'R$'})`} error={errors.amount?.message}>
          <input type="number" inputMode="decimal" step="0.01" className={inputClass} {...register('amount', { valueAsNumber: true })} />
        </Field>
        <Field label="Data" error={errors.date?.message}><input type="date" className={inputClass} {...register('date')} /></Field>
        {crossCurrency && (
          <div className="md:col-span-2">
            <Field label={`Valor recebido (${to.currency})`} error={errors.toAmount?.message} hint="Quanto chegou na conta de destino, já com o câmbio do banco">
              <input type="number" inputMode="decimal" step="0.01" className={inputClass} {...register('toAmount', { setValueAs: optionalNumber })} />
            </Field>
          </div>
        )}
        <div className="md:col-span-3">
          <Field label="Descrição (opcional)" error={errors.description?.message}>
            <input autoComplete="off" className={inputClass} {...register('description')} />
          </Field>
        </div>
        <div className="flex items-end">
          <Button disabled={isSubmitting} className="flex-1 md:flex-none">Transferir</Button>
        </div>
      </form>
      {failed && (
        <div className="mt-3"><ErrorState compact title="Não foi possível salvar" hint="O servidor recusou a transferência. Confira os dados e tente de novo." /></div>
      )}

      {transfers.length > 0 && (
        <ul className="mt-5 divide-y divide-slate-100 border-t border-slate-100" aria-label="Transferências registradas">
          {transfers.slice(0, 20).map((t) => {
            const a = byId.get(t.fromAccountId)
            const b = byId.get(t.toAccountId)
            return (
              <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-1.5 text-sm font-medium">
                    <span className="break-words">{a?.name ?? 'Conta removida'}</span><ArrowRight size={14} className="text-slate-500" aria-label="para" />
                    <span className="break-words">{b?.name ?? 'Conta removida'}</span>
                  </p>
                  <p className="text-xs text-slate-500">{brDate(t.date)}{t.description ? ` · ${t.description}` : ''}</p>
                </div>
                <div className="flex shrink-0 items-center">
                  <span className="mr-1 text-sm font-semibold tabular-nums sm:mr-2">{formatMoney(t.amount, a?.currency)}</span>
                  <button type="button" aria-label={`Excluir transferência de ${brDate(t.date)}`} className={`${icon} hover:bg-red-50 hover:text-red-600`}
                    onClick={() => { if (confirm('Excluir esta transferência?')) void repo.remove(t.id) }}>
                    <Trash2 size={16} aria-hidden />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
