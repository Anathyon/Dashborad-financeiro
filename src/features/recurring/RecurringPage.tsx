import { Pause, Pencil, Play, Repeat, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Card, ErrorState, PageHeader, StatCard } from '@/components/ui/primitives'
import { useAccounts } from '@/features/accounts/useAccounts'
import { FREQUENCY_LABELS, type Recurring, type Transaction } from '@/db'
import { cn } from '@/lib/cn'
import { addDaysIso, brDate, todayIso } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { formatMoney } from '@/lib/money'
import { useCollection } from '@/lib/useCollection'
import { RecurringForm } from './RecurringForm'
import { isRunning, nextOccurrence } from './schedule'
import { monthlyTotals } from './totals'
import { scrollBehavior } from '@/lib/motion'

const icon = 'rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600'

/** Situação da recorrência em uma frase: o que acontece a seguir. */
function statusText(r: Recurring, today: string): string {
  if (r.paused) return 'Pausada: não cria lançamentos até ser retomada'
  const next = nextOccurrence(r, r.generatedThrough ? addDaysIso(r.generatedThrough, 1) : r.startDate)
  if (next === undefined) return `Encerrada em ${brDate(r.endDate ?? today)}`
  return next > today ? `Próximo lançamento em ${brDate(next)}` : 'Criando os lançamentos…'
}

export function RecurringPage() {
  const { items, loading, error, repo } = useCollection<Recurring>('recurring')
  const transactions = useCollection<Transaction>('transactions', 'date')
  const { accounts, byId, rates, ratesError } = useAccounts()
  const [editing, setEditing] = useState<Recurring | null>(null)
  const [formKey, setFormKey] = useState(0)
  const today = todayIso()

  const totals = useMemo(() => monthlyTotals(items, accounts, rates, today), [items, accounts, rates, today])
  const sorted = useMemo(() => [...items].sort((a, b) =>
    Number(isRunning(a, today) === false) - Number(isRunning(b, today) === false) || a.description.localeCompare(b.description, 'pt-BR')), [items, today])

  const startEdit = (r: Recurring) => { setEditing(r); setFormKey((k) => k + 1); window.scrollTo({ top: 0, behavior: scrollBehavior() }) }
  // retomar não cria o que ficou para trás durante a pausa: a contagem recomeça de hoje
  const toggle = (r: Recurring) => void repo.update(r.id, r.paused
    ? { paused: undefined, generatedThrough: [r.generatedThrough, addDaysIso(today, -1)].filter((d): d is string => d !== undefined).sort().at(-1) }
    : { paused: true })

  return (
    <section className="space-y-6">
      <PageHeader title="Recorrentes" subtitle="Salário, aluguel e assinaturas lançados sozinhos na data" />
      {error && <ErrorState error={error} compact />}
      {totals.excluded > 0 && (
        <ErrorState compact title="Totais incompletos" hint={`${totals.excluded} recorrência(s) de contas em moeda estrangeira ficaram fora dos totais porque a cotação está indisponível${ratesError ? '' : ' no momento'}.`} />
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard label="Receitas fixas por mês" value={formatBRL(totals.income)} tone="good" loading={loading} hint="Média mensal das recorrências ativas" />
        <StatCard label="Despesas fixas por mês" value={formatBRL(totals.expense)} tone="bad" loading={loading} />
        <div className="col-span-2 lg:col-span-1">
          <StatCard label="Sobra fixa por mês" value={formatBRL(totals.balance)} tone={totals.balance >= 0 ? 'good' : 'bad'} loading={loading} />
        </div>
      </div>

      <RecurringForm key={`${editing?.id ?? 'new'}-${formKey}`} repo={repo} editing={editing} accounts={accounts} transactions={transactions.items}
        autoFocus={editing !== null || formKey > 0} onDone={() => { setEditing(null); setFormKey((k) => k + 1) }} />

      <Card title="Suas recorrências">
        {loading ? <p className="text-sm text-slate-500">Carregando…</p> : sorted.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma recorrência ainda. Cadastre acima o que se repete (aluguel, salário, assinaturas) e os lançamentos aparecem sozinhos em Transações.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sorted.map((r) => {
              const account = r.accountId ? byId.get(r.accountId) : undefined
              const running = isRunning(r, today)
              return (
                <li key={r.id} className={cn('flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between', !running && 'opacity-70')}>
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-medium">
                      <Repeat size={16} className="shrink-0 text-slate-500" aria-hidden />
                      <span className="break-words">{r.description}</span>
                    </p>
                    <p className="text-xs text-slate-500">{r.category} · {FREQUENCY_LABELS[r.frequency]}{account ? ` · ${account.name}` : ''}</p>
                    <p className="text-xs text-slate-500">{statusText(r, today)}</p>
                    {r.tags && r.tags.length > 0 && <p className="mt-0.5 text-xs text-brand-700">{r.tags.map((t) => `#${t}`).join(' ')}</p>}
                  </div>
                  <div className="flex shrink-0 items-center justify-between gap-1 sm:justify-end">
                    <span className={cn('mr-2 text-sm font-semibold tabular-nums sm:text-base', r.type === 'income' ? 'text-emerald-700' : 'text-red-600')}>
                      {r.type === 'income' ? '+' : '−'} {formatMoney(r.amount, account?.currency ?? 'BRL')}
                    </span>
                    <button type="button" aria-label={`Editar recorrência ${r.description}`} onClick={() => startEdit(r)} className={icon}><Pencil size={16} aria-hidden /></button>
                    {(r.paused || running) && (
                      <button type="button" aria-label={`${r.paused ? 'Retomar' : 'Pausar'} recorrência ${r.description}`} onClick={() => toggle(r)} className={icon}>
                        {r.paused ? <Play size={16} aria-hidden /> : <Pause size={16} aria-hidden />}
                      </button>
                    )}
                    <button type="button" aria-label={`Excluir recorrência ${r.description}`} className={cn(icon, 'hover:bg-red-50 hover:text-red-600')}
                      onClick={() => { if (confirm(`Excluir a recorrência "${r.description}"? Os lançamentos que ela já criou continuam em Transações.`)) void repo.remove(r.id) }}>
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <p className="mt-4 text-xs text-slate-500">
          Os lançamentos são criados quando o app está aberto, na data de cada ocorrência (ou assim que você abre depois). Excluir um lançamento criado por aqui não o recria.
        </p>
      </Card>
    </section>
  )
}
