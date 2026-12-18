import { ArrowLeft, Plus } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useSgsHistory } from '@/api/queries'
import { ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { addYearsIso, brDate, savedAtLabel, todayIso } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import {
  averageDailyTraded, buyAndHoldChecklist, dividendsByYear, dividendsPerShare12m, fairValues, latestPrice, monthlyClosings, periodReturns, ratio, returnSince,
} from './analysis'
import { AssetDividends } from './AssetDividends'
import { FiiIndicators, StockIndicators } from './AssetIndicators'
import { AssetLogo } from './AssetLogo'
import { AssetResults } from './AssetResults'
import { ChecklistCard, CompanyCard, FairPriceCard, MyPosition, PriceAlertCard, ReturnsTable } from './AssetSections'
import { assetTypeLabel, formatBigBRL, formatFraction, formatMultiple } from './format'
import { Change, FavoriteButton, MarketError } from './parts'
import { PriceChart } from './PriceChart'
import { isTicker, normalizeTicker, useAsset, useAssetHistory, usePosition } from './useMarket'

/** Faixa de 52 semanas com a posição da cotação atual (texto completo para leitor de tela). */
function YearRange({ low, high, price }: { low: number; high: number; price: number }) {
  const pos = high > low ? Math.min(100, Math.max(0, ((price - low) / (high - low)) * 100)) : 50
  return (
    <div className="text-xs text-slate-500">
      <p className="sr-only">{`Nas últimas 52 semanas, mínima de ${formatBRL(low)} e máxima de ${formatBRL(high)}.`}</p>
      <div aria-hidden className="flex items-center gap-2">
        <span className="tabular-nums">{formatBRL(low)}</span>
        <span className="relative h-1.5 flex-1 rounded-full bg-gradient-to-r from-red-200 via-slate-200 to-emerald-200">
          <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-800 ring-2 ring-surface" style={{ left: `${pos}%` }} />
        </span>
        <span className="tabular-nums">{formatBRL(high)}</span>
      </div>
      <p aria-hidden className="mt-0.5 text-center">52 semanas</p>
    </div>
  )
}

function Kpi({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl bg-surface p-4 ring-1 ring-slate-200">
      <p className="text-xs text-slate-500">{label}</p>
      <div className="mt-1 text-lg font-semibold tabular-nums sm:text-xl">{children}</div>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

const SECTIONS = [
  ['cotacao', 'Cotação'], ['rentabilidade', 'Rentabilidade'], ['indicadores', 'Indicadores'],
  ['proventos', 'Proventos'], ['resultados', 'Resultados'], ['empresa', 'Sobre'],
] as const

export function AssetPage() {
  const params = useParams()
  const code = normalizeTicker(params.ticker ?? '')
  if (!isTicker(code)) {
    return (
      <section>
        <PageHeader title="Código inválido" subtitle="Use o código da B3, como PETR4, ITUB4 ou HGLG11." />
        <Link to="/mercado" className="text-sm font-medium text-brand-700 underline-offset-2 hover:underline">Buscar no mercado</Link>
      </section>
    )
  }
  // key: ao ir de um ativo para outro, o estado (período do gráfico, formulários) recomeça
  return <AssetView key={code} code={code} />
}

function AssetView({ code }: { code: string }) {
  const [today] = useState(todayIso)
  // Duas consultas ao provedor por ativo: fundamentos com o histórico mensal (cache de horas) e o diário de 1 ano
  // (cache de 30 min), que também dá a cotação. O gráfico começa em 1 ano e usa a mesma consulta.
  const asset = useAsset(code)
  const daily = useAssetHistory(code, '1y')
  const ipca = useSgsHistory('ipca', addYearsIso(today, -10))
  const position = usePosition(code)

  const a = asset.data
  const dailyPoints = daily.data?.points
  const allPoints = a?.monthly
  const live = useMemo(() => latestPrice(dailyPoints, a?.quote), [dailyPoints, a?.quote])
  const price = live?.price
  const name = a?.name
  useDocumentTitle(name ? `${code} · ${name}` : code)

  const derived = useMemo(() => {
    if (!a) return undefined
    const monthly = allPoints ? monthlyClosings(allPoints, today) : []
    const dps12m = dividendsPerShare12m(a.dividends, today)
    const yearly = dividendsByYear(a.dividends, monthly, today)
    const avgTraded = dailyPoints ? averageDailyTraded(dailyPoints) : undefined
    return {
      dps12m, yearly, avgTraded,
      returns: periodReturns(dailyPoints ?? [], monthly, ipca.data ?? [], today),
      checklist: buyAndHoldChecklist(a, { yearly, firstTrade: allPoints?.[0]?.date, avgTraded, today }),
      fair: fairValues(a.stats?.eps, a.stats?.bookValuePerShare, dps12m, a.kind),
    }
  }, [a, allPoints, dailyPoints, ipca.data, today])

  const pe = price !== undefined ? ratio(price, a?.stats?.eps) : undefined
  const yearChange = dailyPoints ? returnSince(dailyPoints, addYearsIso(today, -1), false) : a?.stats?.yearChange
  const buyLink = `/investimentos?comprar=${code}${a?.kind === 'fii' ? '&classe=fii' : ''}`
  // sem nada para mostrar (nem o último dado salvo no aparelho): página de erro
  const notFound = asset.isLoadingError && daily.isLoadingError
  // a atualização falhou, mas o último dado salvo continua na tela (com a hora dele)
  const staleSince = [asset, daily].filter((q) => q.isRefetchError).map((q) => q.dataUpdatedAt)

  if (notFound) {
    return (
      <section className="space-y-4">
        <PageHeader title={code} />
        <MarketError error={asset.error} onRetry={() => { void asset.refetch(); void daily.refetch() }} />
        <Link to="/mercado" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 underline-offset-2 hover:underline"><ArrowLeft size={16} aria-hidden /> Voltar ao mercado</Link>
      </section>
    )
  }

  const isFii = a?.kind === 'fii'
  const sections = SECTIONS.filter(([id]) => !(id === 'resultados' && (isFii || !a?.income.length)) && !(id === 'empresa' && !a?.profile))

  return (
    <article className="space-y-6">
      <Link to="/mercado" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden"><ArrowLeft size={16} aria-hidden /> Mercado</Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <AssetLogo symbol={code} logo={a?.logo} size={56} className="rounded-xl" />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight">{code}</h1>
            {name ? <p className="truncate text-sm text-slate-600">{name}</p> : <Skeleton className="mt-1 h-4 w-40" />}
            <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{assetTypeLabel(code, a?.kind)}</span>
              {a?.profile?.sector && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-brand-800">{a.profile.sector}</span>}
              {isFii && a?.fii?.segment && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-brand-800">{a.fii.segment}</span>}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <FavoriteButton ticker={code} withLabel />
          <Link to={buyLink} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
            <Plus size={16} aria-hidden /> Registrar compra
          </Link>
        </div>
      </header>

      {staleSince.length > 0 && (
        <ErrorState title="Não deu para atualizar agora" hint={`Mostrando os dados salvos ${savedAtLabel(Math.min(...staleSince))}.`} compact
          onRetry={() => { if (asset.isError) void asset.refetch(); if (daily.isError) void daily.refetch() }} />
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="col-span-2 rounded-xl bg-surface p-4 ring-1 ring-slate-200 lg:col-span-1">
          <p className="text-xs text-slate-500">Cotação</p>
          {price === undefined ? <Skeleton className="mt-2 h-8 w-28" /> : (
            <>
              <p className="mt-1 text-2xl font-bold tabular-nums">{formatBRL(price)}</p>
              <Change value={live?.change} className="text-sm" />
              {live?.date && (
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {live.date === today ? 'Hoje, com atraso de até 30 min' : `Fechamento de ${brDate(live.date)}`}
                </p>
              )}
            </>
          )}
          {live?.low !== undefined && live.high !== undefined && <div className="mt-3"><YearRange low={live.low} high={live.high} price={live.price} /></div>}
        </div>
        <Kpi label="Variação em 12 meses"><Change value={yearChange} size="lg" /></Kpi>
        {isFii ? (
          <>
            <Kpi label="P/VP">{formatMultiple(price !== undefined ? ratio(price, a?.fii?.navPerShare) ?? a?.fii?.priceToNav : a?.fii?.priceToNav)}</Kpi>
            <Kpi label="Dividend yield (12m)">{derived && price ? formatFraction(derived.dps12m / price) : '—'}</Kpi>
            <Kpi label="Liquidez diária" hint="média do último ano">{formatBigBRL(derived?.avgTraded)}</Kpi>
          </>
        ) : (
          <>
            <Kpi label="P/L">{pe === undefined ? '—' : pe > 0 ? formatMultiple(pe) : 'Negativo'}</Kpi>
            <Kpi label="P/VP">{formatMultiple(price !== undefined ? ratio(price, a?.stats?.bookValuePerShare) : undefined)}</Kpi>
            <Kpi label="Dividend yield (12m)">{derived && price ? formatFraction(derived.dps12m / price) : '—'}</Kpi>
          </>
        )}
      </div>

      <nav aria-label="Seções da página" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 print:hidden">
        {sections.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="shrink-0 rounded-full px-3 py-1.5 text-sm font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 hover:text-slate-900">{label}</a>
        ))}
      </nav>

      <section id="cotacao" aria-label="Cotação" className="scroll-mt-20 space-y-4">
        <PriceChart ticker={code} monthly={a?.monthly} />
        <div className="grid gap-4 lg:grid-cols-2">
          <MyPosition ticker={code} price={price} buyLink={buyLink} {...position} />
          <PriceAlertCard ticker={code} price={price} />
        </div>
      </section>

      {asset.isPending ? <Skeleton className="h-64" />
      : asset.isLoadingError ? <MarketError error={asset.error} onRetry={() => asset.refetch()} what="os fundamentos deste ativo" />
      : a && derived && (
        <>
          <section id="rentabilidade" aria-label="Rentabilidade" className="scroll-mt-20">
            <ReturnsTable rows={derived.returns} loading={daily.isPending && !daily.isError} ipcaMissing={ipca.isError} />
          </section>

          <section id="indicadores" aria-label="Indicadores" className="scroll-mt-20 space-y-4">
            {isFii
              ? <FiiIndicators asset={a} price={price} dps12m={derived.dps12m} avgTraded={derived.avgTraded} />
              : <StockIndicators asset={a} price={price} dps12m={derived.dps12m} avgTraded={derived.avgTraded} />}
            {isFii ? <FairPriceCard fair={derived.fair} price={price} kind={a.kind} /> : (
              <div className="grid gap-4 xl:grid-cols-2">
                <FairPriceCard fair={derived.fair} price={price} kind={a.kind} />
                <ChecklistCard items={derived.checklist} />
              </div>
            )}
          </section>

          <section id="proventos" aria-label="Proventos" className="scroll-mt-20">
            <AssetDividends dividends={a.dividends} yearly={derived.yearly} dps12m={derived.dps12m} price={price} quantity={position.position?.quantity} today={today} />
          </section>

          {!isFii && a.income.length > 0 && (
            <section id="resultados" aria-label="Resultados" className="scroll-mt-20">
              <AssetResults income={a.income} />
            </section>
          )}

          {a.profile && (
            <section id="empresa" aria-label="Sobre" className="scroll-mt-20">
              <CompanyCard asset={a} />
            </section>
          )}
        </>
      )}

      <p className="text-xs text-slate-500">
        Dados públicos via <a href="https://brapi.dev" target="_blank" rel="noreferrer" className="underline underline-offset-2">brapi.dev</a> (B3, CVM e
        demonstrações das empresas). Cotação com atraso de até 30 minutos; fundamentos atualizados a cada algumas horas. Informação, não recomendação de investimento.
      </p>
    </article>
  )
}
