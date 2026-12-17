import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2, Clock, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { Button, Card, ErrorState, Field, inputClass } from '@/components/ui/primitives'
import type { Account, Goal } from '@/db'
import { activeAccounts } from '@/features/accounts/balances'
import type { Repo } from '@/lib/collection'
import { cn } from '@/lib/cn'
import { brDate, todayIso } from '@/lib/dates'
import { blankMissing, optionalNumber, optionalText } from '@/lib/forms'
import { formatMoney } from '@/lib/money'
import { goalCurrent, goalProgress, simulatorLink, type GoalProgress } from './goals'
import { goalSchema, type GoalForm } from './schema'

const icon = 'rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600'

// blankMissing + shouldUnregister: o reset limpa de verdade os campos opcionais (ver lib/forms.ts)
const empty = (): GoalForm => blankMissing<GoalForm>({ name: '', targetAmount: NaN, targetDate: undefined, savedAmount: undefined, accountId: undefined, annualReturnPct: undefined })
const fromGoal = (g: Goal): GoalForm => blankMissing<GoalForm>({ name: g.name, targetAmount: g.targetAmount, targetDate: g.targetDate, savedAmount: g.savedAmount, accountId: g.accountId, annualReturnPct: g.annualReturnPct })

export function GoalProgressView({ goal, progress }: { goal: Goal; progress: GoalProgress }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-medium">{goal.name}</span>
        <span className="shrink-0 tabular-nums">{formatMoney(progress.current)} de {formatMoney(goal.targetAmount)} <span className="text-xs text-slate-500">({Math.round(progress.ratio * 100)}%)</span></span>
      </div>
      <ProgressBar className="mt-1.5" ratio={progress.ratio} tone={progress.overdue ? 'over' : 'ok'} label={`Meta ${goal.name}`} />
      {progress.achieved ? (
        <p className="mt-1 flex items-center gap-1 text-xs font-medium text-emerald-700"><CheckCircle2 size={14} aria-hidden />Meta atingida</p>
      ) : (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
          <span>Faltam {formatMoney(progress.remaining)}</span>
          {goal.targetDate && <span className="flex items-center gap-1"><Clock size={12} aria-hidden />{progress.overdue ? `Prazo vencido em ${brDate(goal.targetDate)}` : `até ${brDate(goal.targetDate)} (${progress.monthsLeft} ${progress.monthsLeft === 1 ? 'mês' : 'meses'})`}</span>}
          {progress.requiredMonthly !== undefined && <span className="font-medium text-slate-800">Aporte necessário: {formatMoney(progress.requiredMonthly)} por mês</span>}
        </p>
      )}
    </>
  )
}

/** Metas de patrimônio, com progresso e o aporte mensal necessário (ligadas à calculadora de juros compostos). */
export function GoalsCard({ goals, repo, accounts, accountBrl, loading }: {
  goals: Goal[]; repo: Repo<Goal>; accounts: Account[]; accountBrl: ReadonlyMap<string, number>; loading: boolean
}) {
  const [editing, setEditing] = useState<Goal | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const { register, handleSubmit, control, reset, setFocus, formState: { errors, isSubmitting } } =
    useForm<GoalForm>({ resolver: zodResolver(goalSchema), defaultValues: empty(), shouldUnregister: true })
  const linked = useWatch({ control, name: 'accountId' })
  const choices = activeAccounts(accounts).filter((a) => a.kind !== 'credit-card')
  const today = todayIso()

  const [focusRequest, setFocusRequest] = useState(0)
  useEffect(() => { if (focusRequest > 0) setFocus('name') }, [focusRequest, setFocus])

  const onSubmit = handleSubmit((v) => {
    setFailed(null)
    // ligada a uma conta, o valor guardado à mão não vale mais: é apagado do documento
    const data = { ...v, savedAmount: v.accountId ? undefined : v.savedAmount }
    const write = editing ? repo.update(editing.id, data) : repo.add(data)
    write.catch(() => setFailed(v.name))
    setEditing(null)
    reset(empty())
    setFocusRequest((n) => n + 1)
  })
  const startEdit = (g: Goal) => { setEditing(g); reset(fromGoal(g)); setFocusRequest((n) => n + 1) }

  return (
    <Card title="Metas">
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-3 md:grid-cols-6">
        <div className="md:col-span-3">
          <Field label="Nome da meta" error={errors.name?.message}>
            <input autoComplete="off" placeholder="Ex.: Reserva de emergência, Viagem, Entrada do apartamento" className={inputClass} {...register('name')} />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Valor da meta (R$)" error={errors.targetAmount?.message}>
            <input type="number" inputMode="decimal" step="0.01" className={inputClass} {...register('targetAmount', { valueAsNumber: true })} />
          </Field>
        </div>
        <Field label="Prazo (opcional)" error={errors.targetDate?.message}>
          <input type="date" className={inputClass} {...register('targetDate', { setValueAs: optionalText })} />
        </Field>
        {accounts.length > 0 && (
          <div className="md:col-span-2">
            <Field label="Conta da meta" hint="O saldo da conta vira o progresso da meta">
              <select className={inputClass} {...register('accountId', { setValueAs: optionalText })}>
                <option value="">Informar à mão</option>
                {choices.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                {editing?.accountId && !choices.some((a) => a.id === editing.accountId) && <option value={editing.accountId}>Conta indisponível</option>}
              </select>
            </Field>
          </div>
        )}
        {!linked && (
          <div className="md:col-span-2">
            <Field label="Já guardado (R$)" error={errors.savedAmount?.message}>
              <input type="number" inputMode="decimal" step="0.01" min={0} className={inputClass} {...register('savedAmount', { setValueAs: optionalNumber })} />
            </Field>
          </div>
        )}
        <div className="md:col-span-2">
          <Field label="Rendimento esperado (% ao ano)" error={errors.annualReturnPct?.message} hint="Opcional: reduz o aporte mensal necessário">
            <input type="number" inputMode="decimal" step="0.1" min={0} className={inputClass} {...register('annualReturnPct', { setValueAs: optionalNumber })} />
          </Field>
        </div>
        <div className="flex items-end gap-2 md:col-span-6">
          <Button disabled={isSubmitting} className="flex-1 md:flex-none">{editing ? 'Salvar meta' : 'Criar meta'}</Button>
          {editing && <Button type="button" variant="ghost" onClick={() => { setEditing(null); reset(empty()) }}>Cancelar</Button>}
        </div>
      </form>
      {failed && <div className="mt-3"><ErrorState compact title="Não foi possível salvar" hint={`O servidor recusou a meta "${failed}". Confira os dados e tente de novo.`} /></div>}

      <div className="mt-6">
        {loading ? <p className="text-sm text-slate-500">Carregando…</p> : goals.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma meta ainda. Defina quanto quer juntar e até quando: o app calcula o aporte mensal necessário e você pode simular na calculadora de juros compostos.</p>
        ) : (
          <ul className="space-y-5" aria-label="Suas metas">
            {goals.map((g) => {
              const p = goalProgress(g, goalCurrent(g, accountBrl), today)
              return (
                <li key={g.id} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <GoalProgressView goal={g} progress={p} />
                    {!p.achieved && !p.overdue && p.requiredMonthly !== undefined && (
                      <Link to={simulatorLink(g, p)} className="mt-1 inline-block text-xs font-medium text-brand-700 hover:underline">Simular nas calculadoras</Link>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center">
                    <button type="button" aria-label={`Editar meta ${g.name}`} onClick={() => startEdit(g)} className={icon}><Pencil size={16} aria-hidden /></button>
                    <button type="button" aria-label={`Excluir meta ${g.name}`} className={cn(icon, 'hover:bg-red-50 hover:text-red-600')}
                      onClick={() => { if (confirm(`Excluir a meta "${g.name}"?`)) void repo.remove(g.id) }}><Trash2 size={16} aria-hidden /></button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Card>
  )
}
