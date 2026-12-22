import { zodResolver } from '@hookform/resolvers/zod'
import { format } from 'date-fns'
import { Download, FileUp, ListX, Pencil, Repeat, Search, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useController, useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { DateRangeFields } from '@/components/ui/DateRangeFields'
import { MonthNav } from '@/components/ui/MonthNav'
import { TagInput } from '@/components/ui/TagInput'
import { Button, Card, Chip, ErrorState, Field, inputClass, PageHeader, StatCard } from '@/components/ui/primitives'
import { activeAccounts } from '@/features/accounts/balances'
import { useAccounts } from '@/features/accounts/useAccounts'
import { useCategories } from '@/features/categories/useCategories'
import type { Transaction, TransactionType } from '@/db'
import { cn } from '@/lib/cn'
import { downloadTextFile } from '@/lib/download'
import { formatBRL } from '@/lib/format'
import { blankMissing, optionalNumber, optionalText } from '@/lib/forms'
import { formatMoney, splitMoney, toCents } from '@/lib/money'
import { currentMonth, monthLabel, shiftMonth } from '@/lib/month'
import { monthPeriod, type Period } from '@/lib/period'
import { normalizeText } from '@/lib/text'
import { useCollection } from '@/lib/useCollection'
import { categoryOptions, EXPENSE_CATEGORIES } from './categories'
import { toBrlTransactions } from './currency'
import { transactionsToCsv } from './export'
import { describeTransaction, MAX_INSTALLMENTS, planInstallments } from './installments'
import { transactionSchema, type TransactionForm } from './schema'
import { monthKey, totals } from './summary'
import { MAX_TAGS, tagCounts } from './tags'
import { scrollBehavior } from '@/lib/motion'

const today = () => format(new Date(), 'yyyy-MM-dd')
// blankMissing + shouldUnregister: o reset limpa de verdade os campos opcionais; antes as parcelas de uma compra passavam para a seguinte (ver lib/forms.ts)
const empty = (): TransactionForm => blankMissing<TransactionForm>({ type: 'expense', description: '', amount: NaN, category: EXPENSE_CATEGORIES[0], date: today(), accountId: undefined, tags: [], installments: undefined })
/** valor do filtro "Sem conta" */
const NO_ACCOUNT = '__none'
/** lançamentos por vez na lista (um histórico de anos inteiro na tela deixaria o celular lento) */
const PAGE = 50
const brDate = (iso: string) => iso.split('-').reverse().join('/')

const icon = 'rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600'

export function TransactionsPage() {
  const { items, loading, error, repo } = useCollection<Transaction>('transactions', 'date')
  const { accounts, byId, rates, ratesError } = useAccounts()
  const [month, setMonth] = useState(() => currentMonth())
  /** período livre (De/Até); null = um mês por vez */
  const [range, setRange] = useState<Period | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  /** descrição do lançamento que o servidor recusou (null = nenhuma falha) */
  const [failed, setFailed] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all')
  const [query, setQuery] = useState('')
  const [accountFilter, setAccountFilter] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const { custom: customCategories } = useCategories()
  const { register, handleSubmit, control, reset, setValue, setFocus, formState: { errors, isSubmitting } } =
    useForm<TransactionForm>({ resolver: zodResolver(transactionSchema), defaultValues: empty(), shouldUnregister: true })

  // reset() zera as referências dos campos no React Hook Form e elas só voltam depois da próxima
  // renderização: pedir o foco no mesmo instante do reset não faz nada. Por isso o foco é feito aqui.
  const [focusRequest, setFocusRequest] = useState(0)
  useEffect(() => { if (focusRequest > 0) setFocus('description') }, [focusRequest, setFocus])

  // o tipo vem dos botões Receita/Despesa (não de um input): o controller o registra, para ele ir no envio mesmo com
  // shouldUnregister e já ter valor na primeira renderização
  const { field: typeField } = useController({ control, name: 'type' })
  const type = typeField.value
  const { field: tagsField } = useController({ control, name: 'tags' })
  const [installmentCount, amountValue, accountValue] = useWatch({ control, name: ['installments', 'amount', 'accountId'] })
  const editingItem = items.find((t) => t.id === editing)
  const editingAccountId = editingItem?.accountId
  // a categoria do lançamento em edição continua na lista mesmo se foi arquivada ou apagada
  const categories = categoryOptions(type, customCategories, editingItem && editingItem.type === type ? editingItem.category : undefined)
  const knownTags = useMemo(() => tagCounts(items), [items])

  const rangeFrom = range?.from
  const rangeTo = range?.to
  const inView = useMemo(
    () => items.filter((t) => (rangeFrom && rangeTo ? t.date >= rangeFrom && t.date <= rangeTo : monthKey(t.date) === month)),
    [items, month, rangeFrom, rangeTo],
  )
  // os totais somam tudo em reais: lançamentos de contas em dólar/euro entram pela cotação de hoje
  const viewBrl = useMemo(() => toBrlTransactions(inView, accounts, rates), [inView, accounts, rates])
  const sum = totals(viewBrl.items)
  const q = normalizeText(query)
  const hasAccount = (t: Transaction) => t.accountId !== undefined && byId.has(t.accountId)
  const visible = inView.filter((t) =>
    (typeFilter === 'all' || t.type === typeFilter)
    && (!q || normalizeText(`${t.description} ${t.category} ${(t.tags ?? []).join(' ')}`).includes(q))
    && (accountFilter === '' || (accountFilter === NO_ACCOUNT ? !hasAccount(t) : t.accountId === accountFilter))
    && (tagFilter === '' || (t.tags ?? []).includes(tagFilter)))
  const filtering = typeFilter !== 'all' || q !== '' || accountFilter !== '' || tagFilter !== ''
  const viewKey = [month, rangeFrom, rangeTo, typeFilter, q, accountFilter, tagFilter].join('|')
  const [shown, setShown] = useState({ key: viewKey, count: PAGE })
  const limit = shown.key === viewKey ? shown.count : PAGE
  const accountChoices = activeAccounts(accounts)
  // parcelar só vale para despesas novas (cada parcela editada depois é um lançamento comum)
  const showInstallments = !editing && type === 'expense'
  const installmentHint = (() => {
    const n = installmentCount
    if (!n || n < 2 || !Number.isFinite(amountValue) || amountValue <= 0 || toCents(amountValue) < n) return 'Vazio ou 1 = à vista. Com mais parcelas, o valor é o total da compra'
    const parts = splitMoney(amountValue, n)
    const currency = (accountValue && byId.get(accountValue)?.currency) || 'BRL'
    const first = parts[0] ?? 0
    const last = parts.at(-1) ?? 0
    if (first === last) return `${n} parcelas de ${formatMoney(first, currency)}, uma por mês`
    // as primeiras absorvem os centavos que sobram: R$ 100,01 em 3 = 33,34 + 33,34 + 33,33
    const bigger = parts.filter((p) => p === first).length
    const which = bigger === 1 ? 'a primeira' : `as ${bigger} primeiras`
    return `${n} parcelas de ${formatMoney(last, currency)} (${which} de ${formatMoney(first, currency)}), uma por mês`
  })()

  // Não aguardamos a confirmação do servidor: o Firestore aplica a escrita no cache local na hora
  // (e sincroniza depois, mesmo offline). Esperar travaria o formulário sem internet e apagaria
  // o que o usuário já digitou no próximo lançamento. Como o formulário valida os mesmos limites das
  // regras do Firestore, uma recusa do servidor é rara — e, quando ocorre, o aviso diz qual lançamento falhou.
  const onSubmit = handleSubmit((v) => {
    setFailed(null)
    // sem tags, o campo é omitido (e, ao editar, apagado do documento)
    const { installments, ...fields } = v
    const data = { ...fields, tags: v.tags?.length ? v.tags : undefined }
    const count = showInstallments ? (installments ?? 1) : 1
    const write = editing ? repo.update(editing, data)
      : count > 1 ? repo.bulk(planInstallments(v.amount, v.date, count, repo.newId()).map((p) => ({ data: { ...data, amount: p.amount, date: p.date, installment: p.installment } })))
      : repo.add(data)
    write.catch(() => setFailed(v.description))
    // o lançamento novo sempre aparece na lista, mesmo com outro mês (ou um período que não o inclui) aberto
    if (!range || v.date < range.from || v.date > range.to) {
      setRange(null)
      setMonth(monthKey(v.date))
    }
    // Depois de adicionar, mantém tipo, categoria e data para lançar vários seguidos; depois de editar, volta ao padrão.
    reset(editing ? empty() : blankMissing({ ...empty(), type: v.type, category: v.category, date: v.date, accountId: v.accountId, tags: [] }))
    setEditing(null)
    setFocusRequest((n) => n + 1)
  })

  const startEdit = (t: Transaction) => {
    setEditing(t.id)
    reset(blankMissing({ ...empty(), type: t.type, description: t.description, amount: t.amount, category: t.category, date: t.date, accountId: t.accountId, tags: t.tags ?? [] }))
    window.scrollTo({ top: 0, behavior: scrollBehavior() })
    setFocusRequest((n) => n + 1)
  }

  const cancelEdit = () => { setEditing(null); reset(empty()) }

  const removeInstallments = (t: Transaction) => {
    const group = items.filter((x) => x.installment?.group === t.installment?.group)
    if (!confirm(`Excluir as ${group.length} parcelas de "${t.description}"?`)) return
    if (editingItem?.installment?.group === t.installment?.group) cancelEdit()
    void repo.bulk(group.map((x) => ({ id: x.id, remove: true })))
  }

  return (
    <section className="space-y-6">
      <PageHeader title="Transações" subtitle="Registre suas receitas e despesas">
        <div className="flex flex-wrap items-end gap-2">
          {range ? <DateRangeFields value={range} onChange={setRange} /> : <MonthNav value={month} onChange={setMonth} />}
          <Button type="button" variant="ghost" className="px-3 py-1.5"
            onClick={() => setRange(range ? null : { from: monthPeriod(shiftMonth(month, -2)).from, to: monthPeriod(month).to })}>
            {range ? 'Ver por mês' : 'Escolher período'}
          </Button>
        </div>
      </PageHeader>

      {viewBrl.excluded > 0 && (
        <ErrorState compact title="Totais incompletos" hint={`${viewBrl.excluded} lançamento(s) de contas em moeda estrangeira ficaram fora dos totais porque a cotação está indisponível${ratesError ? '' : ' no momento'}.`} />
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard label="Receitas" value={formatBRL(sum.income)} tone="good" loading={loading} />
        <StatCard label="Despesas" value={formatBRL(sum.expense)} tone="bad" loading={loading} />
        <div className="col-span-2 lg:col-span-1">
          <StatCard label={range ? 'Saldo do período' : 'Saldo do mês'} value={formatBRL(sum.balance)} tone={sum.balance >= 0 ? 'good' : 'bad'} loading={loading} />
        </div>
      </div>

      <Card title={editing ? 'Editar transação' : 'Nova transação'}>
        <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-3 md:grid-cols-6">
          <div className="flex gap-2 md:col-span-6">
            {(['expense', 'income'] as const).map((t) => (
              <Chip
                key={t}
                active={type === t}
                activeClassName={t === 'income' ? 'bg-positive text-white ring-positive' : 'bg-negative text-white ring-negative'}
                onClick={() => { setValue('type', t); setValue('category', categoryOptions(t, customCategories)[0] ?? ''); if (t === 'income') setValue('installments', undefined) }}
              >
                {t === 'income' ? 'Receita' : 'Despesa'}
              </Chip>
            ))}
          </div>
          <div className="md:col-span-2">
            <Field label="Descrição" error={errors.description?.message}><input autoComplete="off" className={inputClass} {...register('description')} /></Field>
          </div>
          <Field label="Valor (R$)" error={errors.amount?.message}>
            <input type="number" inputMode="decimal" step="0.01" className={inputClass} {...register('amount', { valueAsNumber: true })} />
          </Field>
          <Field label="Categoria" error={errors.category?.message}>
            <select className={inputClass} {...register('category')}>{categories.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Data" error={errors.date?.message}><input type="date" className={inputClass} {...register('date')} /></Field>
          {(accounts.length > 0) && (
            <Field label="Conta">
              <select className={inputClass} {...register('accountId', { setValueAs: optionalText })}>
                <option value="">Sem conta</option>
                {accountChoices.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                {/* a conta do lançamento em edição pode estar arquivada ou ter sido apagada: sem esta opção o select a perderia */}
                {editingAccountId && !accountChoices.some((a) => a.id === editingAccountId) && (
                  <option value={editingAccountId}>{byId.get(editingAccountId)?.name ?? 'Conta removida'}</option>
                )}
              </select>
            </Field>
          )}
          {showInstallments && (
            <Field label="Parcelas" error={errors.installments?.message} hint={installmentHint}>
              <input type="number" inputMode="numeric" min={1} max={MAX_INSTALLMENTS} step={1} placeholder="1" className={inputClass} {...register('installments', { setValueAs: optionalNumber })} />
            </Field>
          )}
          <div className={showInstallments ? 'md:col-span-3' : 'md:col-span-4'}>
            <Field label="Tags (opcional)" hint="Digite e use Enter ou vírgula. Serve para agrupar lançamentos, como viagem ou reembolsável">
              {(a11y) => (
                <TagInput id={a11y.id} aria-describedby={a11y['aria-describedby']} value={tagsField.value ?? []} onChange={tagsField.onChange}
                  suggestions={knownTags.map((t) => t.tag)} max={MAX_TAGS} />
              )}
            </Field>
          </div>
          <div className="flex items-end gap-2 md:col-span-2">
            <Button disabled={isSubmitting} className="flex-1 md:flex-none">{editing ? 'Salvar' : 'Adicionar'}</Button>
            {editing && <Button type="button" variant="ghost" onClick={cancelEdit}>Cancelar</Button>}
          </div>
        </form>
        {failed && (
          <div className="mt-3">
            <ErrorState compact title="Não foi possível salvar" hint={`O servidor recusou "${failed}". Confira os dados e tente de novo.`} />
          </div>
        )}
      </Card>

      <Card
        title={range ? `Lançamentos de ${brDate(range.from)} a ${brDate(range.to)}` : `Lançamentos de ${monthLabel(month)}`}
        action={
          <div className="flex flex-wrap justify-end gap-2">
            <Link to="/importar" className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
              <FileUp size={16} aria-hidden /> Importar extrato
            </Link>
            <Button type="button" variant="ghost" className="flex items-center gap-2 whitespace-nowrap px-3 py-1.5" disabled={visible.length === 0}
              onClick={() => downloadTextFile(`transacoes-${range ? `${range.from}_a_${range.to}` : month}${filtering ? '-filtrado' : ''}.csv`, transactionsToCsv(visible, (t) => (t.accountId ? byId.get(t.accountId) : undefined)))}>
              <Download size={16} aria-hidden /> Exportar CSV
            </Button>
          </div>
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-auto sm:min-w-64 sm:max-w-xs sm:flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
            <input type="search" aria-label="Buscar lançamentos" placeholder="Buscar por descrição ou categoria" value={query}
              onChange={(e) => setQuery(e.target.value)} className={cn(inputClass, 'pl-9')} />
          </div>
          {([['all', 'Todas'], ['income', 'Receitas'], ['expense', 'Despesas']] as const).map(([value, label]) => (
            <Chip key={value} active={typeFilter === value} onClick={() => setTypeFilter(value)}>{label}</Chip>
          ))}
          {knownTags.length > 0 && (
            <select aria-label="Filtrar por tag" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className={cn(inputClass, 'w-auto')}>
              <option value="">Todas as tags</option>
              {knownTags.map(({ tag, count }) => <option key={tag} value={tag}>#{tag} ({count})</option>)}
            </select>
          )}
          {accounts.length > 0 && (
            <select aria-label="Filtrar por conta" value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className={cn(inputClass, 'w-auto')}>
              <option value="">Todas as contas</option>
              <option value={NO_ACCOUNT}>Sem conta</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.archived ? ' (arquivada)' : ''}</option>)}
            </select>
          )}
        </div>

        {error ? <ErrorState error={error} compact /> : loading ? <p className="text-sm text-slate-500">Carregando…</p> : inView.length === 0 ? (
          <p className="text-sm text-slate-500">{range ? 'Nenhuma transação neste período.' : 'Nenhuma transação neste mês.'}</p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhum lançamento corresponde ao filtro.</p>
        ) : (
          <>
            {filtering && <p className="mb-2 text-xs text-slate-500" aria-live="polite">Mostrando {visible.length} de {inView.length} lançamentos (o CSV exportado inclui só estes)</p>}
            <ul className="divide-y divide-slate-100">
              {visible.slice(0, limit).map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="line-clamp-2 break-words font-medium">{describeTransaction(t)}</p>
                    <p className="text-xs text-slate-500">
                      {t.category} · {brDate(t.date)}{t.accountId && byId.get(t.accountId) ? ` · ${byId.get(t.accountId)?.name}` : ''}
                      {t.recurringId && <span className="ml-2 inline-flex items-center gap-1 text-slate-600"><Repeat size={12} aria-hidden />recorrente</span>}
                    </p>
                    {t.tags && t.tags.length > 0 && (
                      <ul className="mt-1 flex flex-wrap gap-1" aria-label="Tags do lançamento">
                        {t.tags.map((tag) => (
                          <li key={tag}>
                            <button type="button" aria-label={`Filtrar pela tag ${tag}`} onClick={() => setTagFilter(tag)}
                              className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 hover:bg-brand-100 focus-visible:outline-2 focus-visible:outline-brand-600">#{tag}</button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center">
                    <span className={cn('mr-1 text-sm font-semibold tabular-nums sm:mr-2 sm:text-base', t.type === 'income' ? 'text-emerald-700' : 'text-red-600')}>
                      {t.type === 'income' ? '+' : '−'} {formatMoney(t.amount, (t.accountId && byId.get(t.accountId)?.currency) || 'BRL')}
                    </span>
                    <button type="button" aria-label={`Editar ${describeTransaction(t)}`} onClick={() => startEdit(t)} className={icon}><Pencil size={16} aria-hidden /></button>
                    {t.installment && (
                      <button type="button" aria-label={`Excluir todas as parcelas de ${t.description}`} onClick={() => removeInstallments(t)}
                        className={cn(icon, 'hover:bg-red-50 hover:text-red-600')}><ListX size={16} aria-hidden /></button>
                    )}
                    <button type="button" aria-label={`Excluir ${describeTransaction(t)}`} onClick={() => {
                        if (!confirm(`Excluir "${describeTransaction(t)}"?`)) return
                        // salvar uma edição de algo que não existe mais falharia com uma mensagem enganosa
                        if (editing === t.id) cancelEdit()
                        repo.remove(t.id)
                      }}
                      className={cn(icon, 'hover:bg-red-50 hover:text-red-600')}><Trash2 size={16} aria-hidden /></button>
                  </div>
                </li>
              ))}
            </ul>
            {visible.length > limit && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
                <span className="text-slate-500">Exibindo {limit} de {visible.length} (o CSV inclui todos)</span>
                <Button type="button" variant="ghost" className="px-3 py-1.5" onClick={() => setShown({ key: viewKey, count: limit + PAGE })}>
                  Mostrar mais {Math.min(PAGE, visible.length - limit)}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </section>
  )
}
