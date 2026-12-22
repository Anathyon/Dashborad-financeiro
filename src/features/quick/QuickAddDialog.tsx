import { zodResolver } from '@hookform/resolvers/zod'
import { format } from 'date-fns'
import { CheckCircle2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useController, useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { Button, Chip, ErrorState, Field, inputClass } from '@/components/ui/primitives'
import { useBackdropClose } from '@/components/ui/useBackdropClose'
import type { Transaction, TransactionType } from '@/db'
import { activeAccounts } from '@/features/accounts/balances'
import { useAccounts } from '@/features/accounts/useAccounts'
import { useCategories } from '@/features/categories/useCategories'
import { categoryOptions } from '@/features/transactions/categories'
import { transactionSchema, type TransactionForm } from '@/features/transactions/schema'
import { blankMissing, optionalText } from '@/lib/forms'
import { useRepo } from '@/lib/useCollection'
import { isQuickAddShortcut, openQuickAdd, QUICK_ADD_EVENT } from './events'

const blank = (type: TransactionType, category: string): TransactionForm =>
  blankMissing<TransactionForm>({ type, description: '', amount: NaN, category, date: format(new Date(), 'yyyy-MM-dd'), accountId: undefined, tags: [], installments: undefined })

/**
 * Lançamento rápido: uma janela com o essencial (tipo, descrição, valor, categoria, data e conta), aberta de qualquer
 * tela pelo botão "Novo lançamento", pela busca (Ctrl + K) ou por Alt + Shift + N. Parcelas e tags ficam na página
 * de Transações.
 */
export function QuickAddDialog() {
  const dialog = useRef<HTMLDialogElement>(null)
  const backdropClose = useBackdropClose()
  /** n muda a cada abertura: o formulário começa do zero */
  const [session, setSession] = useState<{ type: TransactionType; n: number } | null>(null)

  useEffect(() => {
    const show = (e: Event) => {
      const type: TransactionType = (e as CustomEvent<TransactionType>).detail === 'income' ? 'income' : 'expense'
      setSession((s) => ({ type, n: (s?.n ?? 0) + 1 }))
      if (!dialog.current?.open) dialog.current?.showModal()
    }
    const onKey = (e: KeyboardEvent) => {
      if (!isQuickAddShortcut(e)) return
      e.preventDefault()
      openQuickAdd()
    }
    window.addEventListener(QUICK_ADD_EVENT, show)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener(QUICK_ADD_EVENT, show)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-label="Novo lançamento" // nome fixo: o título só existe com a janela aberta
      onClose={() => setSession(null)}
      {...backdropClose} // clique no fundo escurecido (não um arrasto que termina nele)
      className="m-auto w-[34rem] max-w-[calc(100vw-1.5rem)] rounded-2xl bg-surface p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50 open:motion-safe:animate-fade-up"
    >
      {session && <QuickAddForm key={session.n} initialType={session.type} onClose={() => dialog.current?.close()} />}
    </dialog>
  )
}

function QuickAddForm({ initialType, onClose }: { initialType: TransactionType; onClose: () => void }) {
  const repo = useRepo<Transaction>('transactions', 'date')
  const { accounts } = useAccounts()
  const { custom } = useCategories()
  const [saved, setSaved] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const { register, handleSubmit, control, reset, setValue, setFocus, formState: { errors } } = useForm<TransactionForm>({
    resolver: zodResolver(transactionSchema),
    defaultValues: blank(initialType, categoryOptions(initialType, [])[0] ?? ''),
    shouldUnregister: true,
  })
  const { field: typeField } = useController({ control, name: 'type' })
  const type = typeField.value
  const categories = categoryOptions(type, custom)
  const choices = activeAccounts(accounts)

  // o foco vai para a descrição ao abrir e depois de cada lançamento (o reset só devolve os campos na renderização seguinte)
  const [focusRequest, setFocusRequest] = useState(1)
  useEffect(() => { if (focusRequest > 0) setFocus('description') }, [focusRequest, setFocus])

  // Como na página de Transações, a escrita não é aguardada: o Firestore grava no cache local na hora (inclusive
  // offline) e uma recusa do servidor, rara porque o formulário valida o mesmo que as regras, vira um aviso.
  const onSubmit = handleSubmit((v) => {
    setFailed(null)
    repo.add({ type: v.type, description: v.description, amount: v.amount, category: v.category, date: v.date, accountId: v.accountId })
      .catch(() => setFailed(v.description))
    setSaved(v.description)
    // mantém tipo, categoria, data e conta para lançar vários seguidos
    reset(blankMissing({ ...blank(v.type, v.category), date: v.date, accountId: v.accountId }))
    setFocusRequest((n) => n + 1)
  })

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Novo lançamento</h2>
        <button type="button" aria-label="Fechar" onClick={onClose} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
          <X size={20} aria-hidden />
        </button>
      </div>

      <div className="flex gap-2">
        {(['expense', 'income'] as const).map((t) => (
          <Chip
            key={t}
            active={type === t}
            activeClassName={t === 'income' ? 'bg-positive text-white ring-positive' : 'bg-negative text-white ring-negative'}
            onClick={() => { setValue('type', t); setValue('category', categoryOptions(t, custom)[0] ?? '') }}
          >
            {t === 'income' ? 'Receita' : 'Despesa'}
          </Chip>
        ))}
      </div>

      <Field label="Descrição" error={errors.description?.message}>
        <input autoComplete="off" className={inputClass} placeholder={type === 'income' ? 'Ex.: Salário' : 'Ex.: Mercado'} {...register('description')} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Valor (R$)" error={errors.amount?.message}>
          <input type="number" inputMode="decimal" step="0.01" className={inputClass} {...register('amount', { valueAsNumber: true })} />
        </Field>
        <Field label="Data" error={errors.date?.message}><input type="date" className={inputClass} {...register('date')} /></Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Categoria" error={errors.category?.message}>
          <select className={inputClass} {...register('category')}>{categories.map((c) => <option key={c}>{c}</option>)}</select>
        </Field>
        {choices.length > 0 && (
          <Field label="Conta">
            <select className={inputClass} {...register('accountId', { setValueAs: optionalText })}>
              <option value="">Sem conta</option>
              {choices.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        )}
      </div>

      {saved && !failed && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">
          <CheckCircle2 size={16} aria-hidden className="flex-none" /> “{saved}” foi lançado. Faça o próximo ou feche a janela.
        </p>
      )}
      {failed && <ErrorState compact title="Não foi possível salvar" hint={`O servidor recusou "${failed}". Confira os dados e tente de novo.`} />}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <Link to="/transacoes" onClick={onClose} className="text-sm font-medium text-brand-700 hover:underline">Parcelas e tags na página de Transações</Link>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>{saved ? 'Concluir' : 'Cancelar'}</Button>
          <Button>Lançar</Button>
        </div>
      </div>
    </form>
  )
}
