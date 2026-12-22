import { zodResolver } from '@hookform/resolvers/zod'
import { Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useSearchParams } from 'react-router-dom'
import { RankedBars } from '@/components/ui/RankedBars'
import { Button, Card, ErrorState, Field, inputClass, StatCard } from '@/components/ui/primitives'
import { ASSET_CLASS_LABELS, assetCurrency, assetKey, INDEXER_LABELS, type Investment } from '@/db'
import { cn } from '@/lib/cn'
import { brDate, savedAtLabel, todayIso } from '@/lib/dates'
import { formatBRL, formatPct, formatQuantity } from '@/lib/format'
import { blankMissing, optionalNumber, optionalText } from '@/lib/forms'
import { formatMoney, roundMoney } from '@/lib/money'
import { ManualPriceCard } from './ManualPriceCard'
import { allocationByClass, buildLedger, operationKind, operationOrder, operationValues } from './positions'
import { PositionsTable } from './PositionsTable'
import { ASSET_CLASSES, INDEXERS, investmentSchema, RATE_LIMITS, toInvestmentData, type InvestmentForm } from './schema'
import type { Portfolio } from './usePortfolio'
import { scrollBehavior } from '@/lib/motion'

// blankMissing + shouldUnregister: o reset limpa de verdade os campos opcionais (ver lib/forms.ts)
const empty = (): InvestmentForm => blankMissing<InvestmentForm>({
  kind: 'buy', ticker: '', assetClass: 'stock', quantity: NaN, averagePrice: NaN, purchaseDate: todayIso(),
  fees: undefined, fxRate: undefined, indexer: undefined, rate: undefined, maturityDate: undefined, taxExempt: false,
})

const icon = 'rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600'
const PAGE = 50

const kindLabel = (op: Investment) => (operationKind(op) === 'buy' ? 'compra' : 'venda')

/** Soma do que as vendas passaram da posição (venda maior do que havia na data). */
const totalExcess = (ops: Investment[]) => buildLedger(ops).sales.reduce((s, x) => s + x.excess, 0)

export function PortfolioTab({ portfolio }: { portfolio: Portfolio }) {
  const { ops, rows, ledger, quotes, totalCost, totalValue, loading, prices, today } = portfolio
  const [editing, setEditing] = useState<string | null>(null)
  /** código do ativo cujo salvamento o servidor recusou (null = nenhuma falha) */
  const [failed, setFailed] = useState<string | null>(null)
  /** posição cujo preço está sendo informado */
  const [pricing, setPricing] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  // "Registrar compra" na página de um ativo chega com ?comprar=PETR4 (e &classe=fii): o formulário já abre preenchido
  const [params, setParams] = useSearchParams()
  const [prefill] = useState(() => {
    const ticker = params.get('comprar')?.trim().toUpperCase()
    return ticker && /^[A-Z0-9]{4,10}$/.test(ticker) ? { ticker, assetClass: params.get('classe') === 'fii' ? 'fii' as const : 'stock' as const } : undefined
  })
  // ...e o parâmetro sai do endereço (recarregar a página não preenche de novo)
  useEffect(() => {
    if (!params.has('comprar')) return
    const next = new URLSearchParams(params)
    next.delete('comprar')
    next.delete('classe')
    setParams(next, { replace: true })
  }, [params, setParams])

  const { register, handleSubmit, reset, setFocus, setError, control, formState: { errors, isSubmitting } } =
    useForm<InvestmentForm>({ resolver: zodResolver(investmentSchema), defaultValues: prefill ? { ...empty(), ...prefill } : empty(), shouldUnregister: true })

  // reset() zera as referências dos campos no React Hook Form e elas só voltam depois da próxima
  // renderização: pedir o foco no mesmo instante do reset não faz nada. Por isso o foco é feito aqui.
  const [focusRequest, setFocusRequest] = useState<{ n: number; field: 'ticker' | 'quantity' }>({ n: prefill ? 1 : 0, field: prefill ? 'quantity' : 'ticker' })
  useEffect(() => { if (focusRequest.n > 0) setFocus(focusRequest.field) }, [focusRequest, setFocus])
  const focusField = (field: 'ticker' | 'quantity' = 'ticker') => setFocusRequest((r) => ({ n: r.n + 1, field }))

  const [kind, assetClass, indexer] = useWatch({ control, name: ['kind', 'assetClass', 'indexer'] })
  const currency = assetCurrency(assetClass)
  const symbol = currency === 'USD' ? 'US$' : 'R$'
  const fixedBuy = assetClass === 'fixed-income' && kind === 'buy'

  // sem cotação nenhuma (o ativo vai pelo preço informado ou pelo custo) × com a última cotação salva no aparelho
  const failedQuotes = [...quotes.values()].filter((q) => q.isLoadingError)
  const staleQuotes = [...quotes.values()].filter((q) => q.isRefetchError)
  const allocation = allocationByClass(rows.map((r) => ({ assetClass: r.p.assetClass, value: r.value })))
  const unrealized = roundMoney(totalValue - totalCost)
  const salesById = new Map(ledger.sales.map((s) => [s.id, s]))

  // Escrita otimista (ver TransactionsPage): não bloqueia o formulário esperando o servidor.
  const onSubmit = handleSubmit((v) => {
    const data = toInvestmentData(v)
    // Uma venda (ou a edição de uma compra) não pode deixar alguma venda maior do que a posição naquela data.
    const others = ops.items.filter((o) => o.id !== editing)
    const candidate = { ...data, id: editing ?? '~novo', createdAt: Number.MAX_SAFE_INTEGER } as Investment
    if (totalExcess([...others, candidate]) > totalExcess(others) + 1e-9) {
      const held = buildLedger(others, data.purchaseDate).positions.find((p) => p.key === assetKey(data.assetClass, data.ticker))?.quantity ?? 0
      setError('quantity', {
        message: data.kind === 'sell'
          ? `Em ${brDate(data.purchaseDate)} você tinha ${formatQuantity(held)} de ${data.ticker}`
          : 'Com essa mudança, uma venda posterior ficaria maior que a posição',
      }, { shouldFocus: true })
      return
    }
    setFailed(null)
    const write = editing ? ops.repo.update(editing, data) : ops.repo.add(data)
    write.catch(() => setFailed(data.ticker))
    // depois de adicionar, mantém tipo de operação, classe e data para lançar várias seguidas; limpa o resto
    reset(editing ? empty() : { ...empty(), kind: v.kind, assetClass: v.assetClass, purchaseDate: v.purchaseDate })
    setEditing(null)
    focusField()
  })

  const startEdit = (op: Investment) => {
    setEditing(op.id)
    reset(blankMissing({
      ...empty(), kind: operationKind(op), ticker: op.ticker, assetClass: op.assetClass, quantity: op.quantity, averagePrice: op.averagePrice,
      purchaseDate: op.purchaseDate, fees: op.fees, fxRate: op.fxRate, indexer: op.indexer, rate: op.rate, maturityDate: op.maturityDate, taxExempt: op.taxExempt === true,
    }))
    window.scrollTo({ top: 0, behavior: scrollBehavior() })
    focusField()
  }

  const history = [...ops.items].sort((a, b) => -operationOrder(a, b))
  const pricingRow = rows.find((r) => r.p.key === pricing)

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Total investido" value={formatBRL(totalCost)} loading={loading} />
        <StatCard label="Valor atual" value={formatBRL(totalValue)} loading={loading} />
        <StatCard label="Resultado em aberto" value={formatBRL(unrealized)} tone={unrealized >= 0 ? 'good' : 'bad'} loading={loading}
          hint={totalCost ? formatPct((unrealized / totalCost) * 100) : undefined} />
        <StatCard label="Resultado das vendas" value={formatBRL(ledger.realized)} tone={ledger.realized > 0 ? 'good' : ledger.realized < 0 ? 'bad' : 'neutral'} loading={loading} />
      </div>

      {failedQuotes.length > 0 && (
        <ErrorState error={failedQuotes[0]?.error} onRetry={() => failedQuotes.forEach((q) => q.refetch())} compact>
          <p className="mt-1">Alguns ativos estão sendo exibidos pelo preço informado ou pelo custo.</p>
        </ErrorState>
      )}
      {staleQuotes.length > 0 && (
        <ErrorState title="Não deu para atualizar as cotações agora" compact onRetry={() => staleQuotes.forEach((q) => q.refetch())}
          hint={`Mostrando as últimas cotações salvas; a mais antiga foi salva ${savedAtLabel(Math.min(...staleQuotes.map((q) => q.dataUpdatedAt)))}.`} />
      )}
      {portfolio.seriesError && (
        <ErrorState error={portfolio.seriesError} onRetry={portfolio.retrySeries} compact>
          <p className="mt-1">Sem os índices do Banco Central, a renda fixa aparece pelo custo.</p>
        </ErrorState>
      )}

      <Card title={editing ? 'Editar operação' : 'Nova operação'}>
        <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-6">
          <Field label="Operação"><select className={inputClass} {...register('kind')}>
            <option value="buy">Compra</option><option value="sell">Venda</option></select></Field>
          <Field label="Ativo" error={errors.ticker?.message}>
            <input autoComplete="off" className={cn(inputClass, 'uppercase')} placeholder={assetClass === 'fixed-income' ? 'CDB Banco X 2028' : 'PETR4'} {...register('ticker')} />
          </Field>
          <Field label="Classe"><select className={inputClass} {...register('assetClass')}>
            {ASSET_CLASSES.map((k) => <option key={k} value={k}>{ASSET_CLASS_LABELS[k]}</option>)}</select></Field>
          <Field label="Quantidade" error={errors.quantity?.message}>
            <input type="number" inputMode="decimal" step="any" className={inputClass} {...register('quantity', { valueAsNumber: true })} />
          </Field>
          <Field label={`Preço (${symbol})`} error={errors.averagePrice?.message} hint={assetClass === 'fixed-income' ? 'Com quantidade 1, o valor aplicado' : undefined}>
            {/* step="any": preço médio costuma ter mais de 2 casas (ex.: 38,4567) e cripto muito mais */}
            <input type="number" inputMode="decimal" step="any" className={inputClass} {...register('averagePrice', { valueAsNumber: true })} />
          </Field>
          <Field label="Data" error={errors.purchaseDate?.message}><input type="date" className={inputClass} {...register('purchaseDate')} /></Field>

          <Field label={`Taxas (${symbol}, opcional)`} error={errors.fees?.message}>
            <input type="number" inputMode="decimal" step="any" min={0} className={inputClass} {...register('fees', { setValueAs: optionalNumber })} />
          </Field>
          {currency === 'USD' && (
            <Field label="Dólar na data (R$)" error={errors.fxRate?.message} hint="Cotação do dia da operação">
              <input type="number" inputMode="decimal" step="any" min={0} className={inputClass} {...register('fxRate', { setValueAs: optionalNumber })} />
            </Field>
          )}
          {fixedBuy && (
            <>
              <Field label="Indexador"><select className={inputClass} {...register('indexer', { setValueAs: optionalText })}>
                <option value="">Sem indexador (pelo custo)</option>
                {INDEXERS.map((k) => <option key={k} value={k}>{INDEXER_LABELS[k]}</option>)}</select></Field>
              {indexer && (
                <>
                  <Field label={`Taxa (${RATE_LIMITS[indexer].unit})`} error={errors.rate?.message}>
                    <input type="number" inputMode="decimal" step="any" className={inputClass} {...register('rate', { setValueAs: optionalNumber })} />
                  </Field>
                  <Field label="Vencimento (opcional)" error={errors.maturityDate?.message}>
                    <input type="date" className={inputClass} {...register('maturityDate', { setValueAs: optionalText })} />
                  </Field>
                  <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
                    <input type="checkbox" className="size-4 accent-brand-600" {...register('taxExempt')} />
                    Isento de IR (LCI, LCA…)
                  </label>
                </>
              )}
            </>
          )}
          <div className="flex items-end gap-2 sm:col-span-2 md:col-span-6 md:justify-end">
            <Button disabled={isSubmitting} className="flex-1 md:flex-none">{editing ? 'Salvar' : 'Adicionar'}</Button>
            {editing && <Button type="button" variant="ghost" onClick={() => { setEditing(null); reset(empty()) }}>Cancelar</Button>}
          </div>
        </form>
        {failed && (
          <div className="mt-3">
            <ErrorState compact title="Não foi possível salvar" hint={`O servidor recusou ${failed}. Confira os dados e tente de novo.`} />
          </div>
        )}
      </Card>

      {pricingRow && (
        <ManualPriceCard key={pricingRow.p.key} row={pricingRow} repo={prices.repo} today={today}
          onClose={() => setPricing(null)} onFailed={(ticker) => setFailed(`o preço de ${ticker}`)} />
      )}

      {portfolio.error ? <ErrorState error={portfolio.error} compact /> : loading ? <p className="text-sm text-slate-500">Carregando…</p> : ops.items.length === 0 ? (
        <Card title="Carteira"><p className="text-sm text-slate-500">Nenhum investimento cadastrado.</p></Card>
      ) : (
        <>
          {rows.length > 0 && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Card title="Posições" className={allocation.length > 1 ? 'lg:col-span-2' : 'lg:col-span-3'}>
                <PositionsTable rows={rows} onPrice={(key) => { setPricing(key); window.scrollTo({ top: 0, behavior: scrollBehavior() }) }} />
              </Card>
              {/* com uma só classe seria uma barra de 100%: o número já está nas posições */}
              {allocation.length > 1 && (
                <Card title="Alocação por tipo">
                  <RankedBars
                    rows={allocation.map((a) => ({ key: a.assetClass, label: ASSET_CLASS_LABELS[a.assetClass], value: a.value, note: formatPct(a.share, 0) }))}
                    format={formatBRL}
                  />
                </Card>
              )}
            </div>
          )}

          {ledger.closed.length > 0 && (
            <Card title="Ativos vendidos">
              <ul className="divide-y divide-slate-100 text-sm">
                {ledger.closed.map((p) => (
                  <li key={p.key} className="flex justify-between gap-3 py-2">
                    <span><span className="font-medium">{p.ticker}</span> <span className="text-xs text-slate-500">{ASSET_CLASS_LABELS[p.assetClass]}</span></span>
                    <span className={cn('tabular-nums', p.realized >= 0 ? 'text-emerald-700' : 'text-red-600')}>{formatBRL(p.realized)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="Operações registradas">
            <ul className="divide-y divide-slate-100">
              {(showAll ? history : history.slice(0, PAGE)).map((op) => {
                const v = operationValues(op)
                const sale = salesById.get(op.id)
                const cur = assetCurrency(op.assetClass)
                return (
                  <li key={op.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="break-words font-medium">
                        {op.ticker.toUpperCase()} <span className="text-xs font-normal text-slate-500">{ASSET_CLASS_LABELS[op.assetClass]}</span>{' '}
                        <span className={cn('rounded px-1.5 py-0.5 text-xs font-medium', v.kind === 'buy' ? 'bg-slate-100 text-slate-700' : 'bg-amber-50 text-amber-800')}>{v.kind === 'buy' ? 'Compra' : 'Venda'}</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatQuantity(op.quantity)} × {formatMoney(op.averagePrice, cur)}
                        {v.fees > 0 && <> · taxas {formatMoney(v.fees, cur)}</>}
                        {op.fxRate !== undefined && <> · dólar {formatBRL(op.fxRate)}</>}
                        {' · '}{brDate(op.purchaseDate)}
                      </p>
                      {sale && (
                        <p className={cn('text-xs', sale.result >= 0 ? 'text-emerald-700' : 'text-red-600')}>Resultado da venda: {formatBRL(sale.result)}</p>
                      )}
                      {sale && sale.excess > 0 && (
                        <p className="text-xs text-amber-700">Vende {formatQuantity(sale.excess)} a mais do que havia na data: confira as compras.</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center">
                      <span className="mr-1 text-sm font-semibold tabular-nums sm:mr-2">{formatBRL(v.brl)}</span>
                      <button type="button" aria-label={`Editar ${kindLabel(op)} de ${op.ticker}`} onClick={() => startEdit(op)} className={icon}><Pencil size={16} aria-hidden /></button>
                      <button type="button" aria-label={`Excluir ${kindLabel(op)} de ${op.ticker}`} onClick={() => {
                          if (!confirm(`Remover esta ${kindLabel(op)} de ${op.ticker}?`)) return
                          // salvar uma edição de algo que não existe mais falharia com uma mensagem enganosa
                          if (editing === op.id) { setEditing(null); reset(empty()) }
                          void ops.repo.remove(op.id)
                        }}
                        className={cn(icon, 'hover:bg-red-50 hover:text-red-600')}><Trash2 size={16} aria-hidden /></button>
                    </div>
                  </li>
                )
              })}
            </ul>
            {!showAll && history.length > PAGE && (
              <div className="mt-3 flex items-center justify-between gap-3 text-sm text-slate-500">
                <span>Exibindo {PAGE} de {history.length}</span>
                <Button type="button" variant="ghost" onClick={() => setShowAll(true)}>Mostrar todas</Button>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  )
}
