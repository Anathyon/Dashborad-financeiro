import { ArrowLeft } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, Card, ErrorState, Field, inputClass, PageHeader } from '@/components/ui/primitives'
import type { Transaction } from '@/db'
import { activeAccounts } from '@/features/accounts/balances'
import { useAccounts } from '@/features/accounts/useAccounts'
import { useCategories } from '@/features/categories/useCategories'
import { categoryOptions } from '@/features/transactions/categories'
import { cn } from '@/lib/cn'
import { brDate } from '@/lib/dates'
import { plural } from '@/lib/format'
import { formatMoney, sumMoney, type Currency } from '@/lib/money'
import { useCollection } from '@/lib/useCollection'
import { buildHistory, CATEGORY_SOURCE_LABELS } from './categorize'
import { decodeStatement } from './decode'
import { MAX_FILE_BYTES, parseStatement } from './parse'
import { buildPreview, selectedByDefault, toTransactions, type PreviewRow } from './preview'
import type { ParsedStatement } from './types'
import { useImportRules } from './useImportRules'

/** Linhas por página da prévia: um ano de extrato inteiro na tela deixaria o celular lento. */
const PAGE_SIZE = 100
const link = 'font-medium text-brand-700 hover:underline'
const checkbox = 'size-4 shrink-0 accent-brand-600'

interface Loaded {
  fileName: string
  statement: ParsedStatement
}

export function ImportPage() {
  const { items: transactions, loading: loadingTransactions, repo } = useCollection<Transaction>('transactions', 'date')
  const { accounts, byId } = useAccounts()
  const { custom } = useCategories()
  const { rules } = useImportRules()
  const [params] = useSearchParams()

  const choices = useMemo(() => activeAccounts(accounts), [accounts])
  const [accountChoice, setAccountChoice] = useState<string | null>(() => params.get('conta'))
  // a conta pedida (no link de Contas ou no seletor) vale se existir e estiver ativa; senão, a primeira conta
  const accountId = accountChoice !== null && (accountChoice === '' || choices.some((a) => a.id === accountChoice))
    ? accountChoice
    : (choices[0]?.id ?? '')
  const account = accountId ? byId.get(accountId) : undefined
  const currency: Currency = account?.currency ?? 'BRL'

  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const readSeq = useRef(0)
  /** null = o padrão (inverter só em CSV de cartão de crédito) */
  const [invertChoice, setInvertChoice] = useState<boolean | null>(null)
  /** marcações feitas à mão (o resto segue o padrão de cada linha) */
  const [picks, setPicks] = useState<ReadonlyMap<string, boolean>>(() => new Map())
  /** categorias trocadas à mão */
  const [overrides, setOverrides] = useState<ReadonlyMap<string, string>>(() => new Map())
  const [page, setPage] = useState(0)
  const [importedCount, setImportedCount] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)

  const statement = loaded?.statement ?? null
  // Fatura de cartão em CSV costuma trazer as compras como valores positivos; no OFX o padrão já é compra negativa.
  const invert = statement !== null && !statement.signKnown && (invertChoice ?? (statement.format === 'csv' && account?.kind === 'credit-card'))

  const history = useMemo(() => buildHistory(transactions), [transactions])
  const preview = useMemo(() => (statement
    ? buildPreview(statement.rows, {
      accountId: accountId || undefined,
      invert,
      transactions,
      rules,
      history,
      valid: (c, type) => categoryOptions(type, custom).includes(c),
    })
    : []), [statement, accountId, invert, transactions, rules, history, custom])

  const categoryOf = (r: PreviewRow) => overrides.get(r.id) ?? r.category
  const isSelected = (r: PreviewRow) => r.status !== 'imported' && (picks.get(r.id) ?? selectedByDefault(r))
  const selected = preview.filter(isSelected)
  const count = (status: PreviewRow['status']) => preview.filter((r) => r.status === status).length
  const incomeTotal = sumMoney(selected.filter((r) => r.type === 'income').map((r) => r.amount))
  const expenseTotal = sumMoney(selected.filter((r) => r.type === 'expense').map((r) => r.amount))
  const pages = Math.max(1, Math.ceil(preview.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = preview.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)

  /** recomeça a revisão (outro arquivo, outra conta ou outro sentido dos valores) */
  const resetReview = () => {
    setPicks(new Map())
    setOverrides(new Map())
    setPage(0)
    setImportedCount(null)
    setFailed(false)
  }

  const onFile = async (file: File | undefined) => {
    const seq = ++readSeq.current
    resetReview()
    setInvertChoice(null)
    setReadError(null)
    setLoaded(null)
    if (!file) return
    if (file.size > MAX_FILE_BYTES) {
      setReadError('O arquivo passa de 5 MB. Exporte um período menor.')
      return
    }
    setReading(true)
    try {
      const result = parseStatement(decodeStatement(await file.arrayBuffer()))
      if (seq !== readSeq.current) return // outro arquivo foi escolhido enquanto este era lido
      if (result.ok) setLoaded({ fileName: file.name, statement: result })
      else setReadError(result.error)
    } catch {
      if (seq === readSeq.current) setReadError('Não foi possível ler o arquivo. Tente exportar o extrato de novo.')
    } finally {
      if (seq === readSeq.current) setReading(false)
    }
  }

  // Escrita otimista, como nos demais formulários: as linhas viram "já importado" na hora, mesmo sem internet.
  // Os ids são determinísticos, então repetir a importação (ou clicar duas vezes) nunca duplica nada.
  const runImport = () => {
    const chosen = selected.map((r) => ({ ...r, category: categoryOf(r) }))
    if (chosen.length === 0) return
    setFailed(false)
    setImportedCount(chosen.length)
    setPicks(new Map())
    repo.bulk(toTransactions(chosen, accountId || undefined)).catch(() => setFailed(true))
  }

  const setAll = (value: boolean) => setPicks(new Map(preview.filter((r) => r.status !== 'imported').map((r) => [r.id, value])))

  const first = preview[0]?.date
  const last = preview.at(-1)?.date
  const summary = [
    count('imported') > 0 && plural(count('imported'), 'já importado', 'já importados'),
    count('duplicate') > 0 && plural(count('duplicate'), 'possível duplicado', 'possíveis duplicados'),
    count('card-payment') > 0 && plural(count('card-payment'), 'pagamento de fatura', 'pagamentos de fatura'),
  ].filter(Boolean)

  return (
    <section className="space-y-6">
      <PageHeader title="Importar extrato" subtitle="Traga os lançamentos do banco a partir de um arquivo OFX ou CSV">
        <Link to="/transacoes" className={cn(link, 'flex items-center gap-1 text-sm')}><ArrowLeft size={16} aria-hidden /> Transações</Link>
      </PageHeader>

      <Card title="Arquivo do extrato">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Conta do extrato" hint="Os lançamentos entram nesta conta e passam a contar no saldo dela">
            <select className={inputClass} value={accountId} onChange={(e) => { setAccountChoice(e.target.value); setInvertChoice(null); resetReview() }}>
              <option value="">Sem conta</option>
              {choices.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label="Arquivo (OFX ou CSV)" hint="Até 5 MB. O arquivo é lido só neste aparelho; só os lançamentos que você confirmar são salvos">
            <input type="file" accept=".ofx,.qfx,.csv,.txt,text/csv,application/x-ofx" onChange={(e) => void onFile(e.target.files?.[0])}
              className={cn(inputClass, 'py-1.5 file:mr-3 file:rounded file:border-0 file:bg-brand-50 file:px-3 file:py-1 file:text-sm file:font-medium file:text-brand-700')} />
          </Field>
        </div>
        {reading && <p className="mt-3 text-sm text-slate-500" role="status">Lendo o arquivo…</p>}
        {readError && <div className="mt-3"><ErrorState compact title="Não foi possível ler o arquivo" hint={readError} /></div>}
        {!loaded && !reading && !readError && (
          <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>No app ou no site do banco, abra o extrato e procure <strong>Exportar</strong> ou <strong>Baixar</strong>. Prefira OFX (às vezes chamado de Money ou Quicken); CSV também funciona. PDF não serve.</li>
            <li>Fatura de cartão: escolha a conta do cartão antes do arquivo.</li>
            <li>Importar o mesmo arquivo de novo não duplica nada: o que já entrou aparece como já importado.</li>
          </ul>
        )}
      </Card>

      {loaded && statement && (
        <Card title="Confira os lançamentos">
          <div className="space-y-2 text-sm text-slate-600">
            <p>
              {plural(preview.length, 'lançamento', 'lançamentos')} em <strong className="break-all">{loaded.fileName}</strong>
              {first && last && (first === last ? <>, em {brDate(first)}</> : <>, de {brDate(first)} a {brDate(last)}</>)}.
              {statement.skipped > 0 && ` ${plural(statement.skipped, 'linha ficou', 'linhas ficaram')} de fora por data ou valor ilegível.`}
            </p>
            {statement.currency && statement.currency !== currency && (
              <p className="text-amber-700">
                O arquivo está em {statement.currency}, mas {account ? `a conta ${account.name} é em ${currency}` : 'lançamentos sem conta são em BRL'}. Confira se escolheu a conta certa.
              </p>
            )}
            {!statement.signKnown && (
              <label className="flex items-start gap-2">
                <input type="checkbox" className={cn(checkbox, 'mt-0.5')} checked={invert}
                  onChange={(e) => { setInvertChoice(e.target.checked); resetReview() }} />
                <span>Os gastos aparecem como valores positivos no arquivo (comum em faturas de cartão)</span>
              </label>
            )}
            <p>
              Categorias escolhidas aqui são lembradas nas próximas importações. Para regras gerais, como tudo que contém “uber”,
              use <Link to="/configuracoes" className={link}>Regras de categorização</Link>.
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-y border-slate-100 py-3">
            <p className="text-sm" aria-live="polite">
              <strong>{plural(selected.length, 'marcado', 'marcados')}</strong>
              {selected.length > 0 && <span className="text-slate-600"> · entradas {formatMoney(incomeTotal, currency)} · saídas {formatMoney(expenseTotal, currency)}</span>}
              {summary.length > 0 && <span className="block text-xs text-slate-500">{summary.join(' · ')}</span>}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" className="px-3 py-1.5" onClick={() => setAll(true)}>Marcar todos</Button>
              <Button type="button" variant="ghost" className="px-3 py-1.5" onClick={() => setAll(false)}>Desmarcar todos</Button>
            </div>
          </div>

          <ul className="divide-y divide-slate-100" aria-label="Lançamentos do extrato">
            {visible.map((r) => {
              const label = `${r.description} de ${brDate(r.date)}`
              const category = categoryOf(r)
              const done = r.status === 'imported'
              return (
                <li key={r.id} className={cn('flex items-start gap-3 py-3', done && 'bg-slate-50')}>
                  <input type="checkbox" className={cn(checkbox, 'mt-1')} aria-label={`Importar ${label}`} checked={isSelected(r)} disabled={done}
                    onChange={(e) => setPicks((m) => new Map(m).set(r.id, e.target.checked))} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium">{r.description}</p>
                    <p className="text-xs text-slate-500">{brDate(r.date)}<StatusNote row={r} /></p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <select aria-label={`Categoria de ${label}`} value={category} disabled={done} className={cn(inputClass, 'w-auto py-1 text-xs')}
                        onChange={(e) => setOverrides((m) => new Map(m).set(r.id, e.target.value))}>
                        {categoryOptions(r.type, custom, category).map((c) => <option key={c}>{c}</option>)}
                      </select>
                      {!done && !overrides.has(r.id) && <span className="text-xs text-slate-500">{CATEGORY_SOURCE_LABELS[r.source]}</span>}
                    </div>
                  </div>
                  <span className={cn('shrink-0 text-sm font-semibold tabular-nums', r.type === 'income' ? 'text-emerald-700' : 'text-red-600')}>
                    {r.type === 'income' ? '+' : '−'} {formatMoney(r.amount, currency)}
                  </span>
                </li>
              )
            })}
          </ul>

          {pages > 1 && (
            <nav aria-label="Páginas da prévia" className="mt-3 flex items-center justify-between gap-2 text-sm">
              <Button type="button" variant="ghost" className="px-3 py-1.5" disabled={current === 0} onClick={() => setPage(current - 1)}>Anteriores</Button>
              <span className="text-slate-600">Página {current + 1} de {pages}</span>
              <Button type="button" variant="ghost" className="px-3 py-1.5" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Próximos</Button>
            </nav>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
            <Button type="button" onClick={runImport} disabled={selected.length === 0 || loadingTransactions}>
              Importar {plural(selected.length, 'lançamento', 'lançamentos')}
            </Button>
            {loadingTransactions && <span className="text-sm text-slate-500">Conferindo o que já foi importado…</span>}
            {importedCount !== null && !failed && (
              <p role="status" className="text-sm font-medium text-emerald-700">
                {plural(importedCount, 'lançamento importado', 'lançamentos importados')}. <Link to="/transacoes" className={link}>Ver em Transações</Link>
              </p>
            )}
          </div>
          {failed && (
            <div className="mt-3">
              <ErrorState compact title="Parte da importação não foi salva"
                hint="O servidor recusou alguns lançamentos. Escolha o arquivo de novo: o que já entrou aparece como já importado e nada é duplicado." />
            </div>
          )}
        </Card>
      )}
    </section>
  )
}

function StatusNote({ row }: { row: PreviewRow }) {
  if (row.status === 'new') return null
  if (row.status === 'imported') return <> · já importado</>
  if (row.status === 'card-payment') {
    return <span className="text-amber-700"> · parece pagamento de fatura: registre como transferência em Contas, senão o gasto conta duas vezes</span>
  }
  return (
    <span className="text-amber-700">
      {' '}· parece já lançado{row.similar ? `: “${row.similar.description}” em ${brDate(row.similar.date)}` : ''}
    </span>
  )
}
