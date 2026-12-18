import { ChevronLeft, ChevronRight, Search, Star } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { BROWSE_CATEGORY_LABELS, BROWSE_SORT_LABELS, type BrowseCategory, type BrowseSort, type MarketItem } from '@/api/market'
import { useQuotes } from '@/api/queries'
import { Card, Chip, inputClass, PageHeader, Skeleton } from '@/components/ui/primitives'
import { assetKey } from '@/db'
import { cn } from '@/lib/cn'
import { formatBRL, plural } from '@/lib/format'
import { AssetLogo } from './AssetLogo'
import { MarketWidget } from './MarketWidget'
import { assetPath, formatBigBRL } from './format'
import { Change, FavoriteButton, MarketError } from './parts'
import { sectorLabel } from './sectors'
import { isTicker, normalizeTicker, useAssetSearch, useBrowse, useWatchlist } from './useMarket'

const CATEGORIES = Object.keys(BROWSE_CATEGORY_LABELS) as BrowseCategory[]
const SORTS = Object.keys(BROWSE_SORT_LABELS) as BrowseSort[]
const isCategory = (v: string | null): v is BrowseCategory => CATEGORIES.includes(v as BrowseCategory)
const isSort = (v: string | null): v is BrowseSort => SORTS.includes(v as BrowseSort)

/** Busca por código ou nome. Enter com um código completo abre o ativo direto. */
function AssetSearch() {
  const [text, setText] = useState('')
  const navigate = useNavigate()
  const search = useAssetSearch(text)
  const resultsId = useId()
  const items = search.data ?? []
  const code = normalizeTicker(text)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const exact = items.find((i) => i.symbol === code)
    if (exact || isTicker(code)) navigate(assetPath(exact?.symbol ?? code))
    else if (items[0]) navigate(assetPath(items[0].symbol))
  }

  const status = !text.trim() ? '' : !search.searchable ? 'Digite pelo menos 2 letras ou números.'
    : search.typing || search.isFetching ? 'Buscando…'
    : search.isError ? '' : items.length === 0 ? 'Nenhum ativo encontrado.' : plural(items.length, 'ativo encontrado', 'ativos encontrados')

  return (
    <Card>
      <form role="search" onSubmit={submit} className="space-y-3">
        <label htmlFor={`${resultsId}-q`} className="block text-sm font-medium">Buscar ativo</label>
        <div className="relative">
          <Search size={18} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            id={`${resultsId}-q`}
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Código ou nome: PETR4, Itaú, HGLG11…"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={`${resultsId}-status`}
            className={cn(inputClass, 'py-3 pl-10 text-base')}
          />
        </div>
      </form>
      <p id={`${resultsId}-status`} role="status" className="mt-2 text-xs text-slate-500">{status}</p>
      {search.isError && <div className="mt-2"><MarketError error={search.error} onRetry={() => search.refetch()} compact what="a busca" /></div>}
      {items.length > 0 && search.searchable && (
        <ul className="mt-2 divide-y divide-slate-100" aria-label="Resultados da busca">
          {items.map((item) => (
            <li key={item.symbol}>
              <Link to={assetPath(item.symbol)} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-brand-600">
                <AssetLogo symbol={item.symbol} logo={item.logo} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{item.symbol}</span>
                  <span className="block truncate text-xs text-slate-500">{item.name}</span>
                </span>
                {item.price !== undefined && <span className="text-sm tabular-nums">{formatBRL(item.price)}</span>}
                <Change value={item.changePct === undefined ? undefined : item.changePct / 100} className="w-20 justify-end text-xs" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Favoritos com a cotação do momento e o preço-alvo, quando houver. */
function Favorites() {
  const watchlist = useWatchlist()
  const quotes = useQuotes(watchlist.items.map((w) => ({ ticker: w.id, assetClass: 'stock' as const })))

  return (
    <Card title="Favoritos">
      {watchlist.loading ? <Skeleton className="h-16" />
      : watchlist.error ? <MarketError error={watchlist.error} compact />
      : watchlist.items.length === 0 ? (
        <p className="flex items-start gap-2 text-sm text-slate-500">
          <Star size={16} aria-hidden className="mt-0.5 shrink-0" />
          Toque na estrela de um ativo para acompanhá-lo aqui e, se quiser, receber um aviso quando ele chegar ao preço que você espera.
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {watchlist.items.map((w) => {
            const q = quotes.get(assetKey('stock', w.id))
            return (
              <li key={w.id} className="flex items-center gap-2 rounded-lg p-2 ring-1 ring-slate-200 transition hover:ring-brand-300 motion-reduce:transition-none">
                <Link to={assetPath(w.id)} className="flex min-w-0 flex-1 items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-brand-600">
                  <AssetLogo symbol={w.id} logo={q?.data?.logo} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{w.id}</span>
                    <span className="block text-xs text-slate-500">
                      {w.target !== undefined ? `Alvo: ${w.direction === 'above' ? 'acima de' : 'abaixo de'} ${formatBRL(w.target)}` : 'Sem preço-alvo'}
                    </span>
                  </span>
                  <span className="text-right text-sm">
                    {q?.isPending ? <Skeleton className="h-4 w-16" />
                    : q?.data ? <><span className="block tabular-nums">{formatBRL(q.data.price)}</span><Change value={q.data.changePct / 100} className="text-xs" /></>
                    : <span className="text-xs text-slate-500">sem cotação</span>}
                  </span>
                </Link>
                <FavoriteButton ticker={w.id} />
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function BrowseRow({ item, sort }: { item: MarketItem; sort: BrowseSort }) {
  return (
    <tr className="transition-colors hover:bg-slate-50 motion-reduce:transition-none">
      {/* w-full + max-w-0: a coluna do nome fica com a sobra e encolhe (com reticências) no celular */}
      <td className="w-full max-w-0 py-2 pr-3">
        <Link to={assetPath(item.symbol)} className="flex min-w-0 items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-brand-600">
          <AssetLogo symbol={item.symbol} logo={item.logo} size={32} />
          <span className="min-w-0">
            <span className="block font-semibold">{item.symbol}</span>
            <span className="block truncate text-xs text-slate-500">{item.name}</span>
          </span>
        </Link>
      </td>
      <td className="hidden whitespace-nowrap py-2 pr-3 text-xs text-slate-500 lg:table-cell">{sectorLabel(item.sector) ?? '—'}</td>
      <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">
        {item.price === undefined ? '—' : formatBRL(item.price)}
        {/* no celular a variação vem embaixo da cotação */}
        <Change value={item.changePct === undefined ? undefined : item.changePct / 100} className="flex justify-end text-xs sm:hidden" />
      </td>
      <td className="hidden whitespace-nowrap py-2 pr-3 text-right sm:table-cell"><Change value={item.changePct === undefined ? undefined : item.changePct / 100} /></td>
      <td className="hidden whitespace-nowrap py-2 pr-3 text-right tabular-nums sm:table-cell">
        {sort === 'marketcap' ? formatBigBRL(item.marketCap) : formatBigBRL(item.volume !== undefined && item.price !== undefined ? item.volume * item.price : undefined)}
      </td>
      <td className="py-2 text-right"><FavoriteButton ticker={item.symbol} /></td>
    </tr>
  )
}

/** Explorador: categoria, ordem e páginas, guardados no endereço (dá para voltar e compartilhar). */
function Browse() {
  const [params, setParams] = useSearchParams()
  const category: BrowseCategory = isCategory(params.get('tipo')) ? params.get('tipo') as BrowseCategory : 'acoes'
  const sort: BrowseSort = isSort(params.get('ordem')) ? params.get('ordem') as BrowseSort : 'volume'
  const page = Math.min(100, Math.max(1, Number.parseInt(params.get('pagina') ?? '1', 10) || 1))
  const browse = useBrowse(category, sort, page)

  const update = (next: { tipo?: BrowseCategory; ordem?: BrowseSort; pagina?: number }) => {
    const p = new URLSearchParams(params)
    const set = (key: string, value: string | undefined, fallback: string) => { if (value === undefined || value === fallback) p.delete(key); else p.set(key, value) }
    set('tipo', next.tipo ?? category, 'acoes')
    set('ordem', next.ordem ?? sort, 'volume')
    set('pagina', String(next.pagina ?? 1), '1')
    setParams(p, { replace: true })
  }

  const data = browse.data
  const totalPages = data?.totalPages ?? 1
  const movers = sort === 'gainers' || sort === 'losers'

  return (
    <Card>
      <div className="space-y-3">
        <div role="group" aria-label="Tipo de ativo" className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => <Chip key={c} active={category === c} onClick={() => update({ tipo: c })}>{BROWSE_CATEGORY_LABELS[c]}</Chip>)}
        </div>
        <div role="group" aria-label="Ordenar por" className="flex flex-wrap gap-2">
          {SORTS.map((s) => (
            <Chip key={s} active={sort === s} onClick={() => update({ ordem: s })} className="px-3 py-1 text-xs">{BROWSE_SORT_LABELS[s]}</Chip>
          ))}
        </div>
      </div>

      {browse.isPending ? (
        <div className="mt-4 space-y-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : browse.isError && !data ? (
        <div className="mt-4"><MarketError error={browse.error} onRetry={() => browse.refetch()} what="a lista de ativos" /></div>
      ) : data && data.items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">Nenhum ativo nesta lista agora.</p>
      ) : data && (
        <>
          <div className={cn('mt-4 overflow-x-auto transition-opacity motion-reduce:transition-none', browse.isPlaceholderData && 'opacity-60')} aria-busy={browse.isPlaceholderData}>
            <table className="w-full text-sm">
              <caption className="sr-only">{`${BROWSE_CATEGORY_LABELS[category]} — ${BROWSE_SORT_LABELS[sort]}, página ${data.page} de ${totalPages}`}</caption>
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th scope="col" className="pb-2 pr-3 font-medium">Ativo</th>
                  <th scope="col" className="hidden pb-2 pr-3 font-medium lg:table-cell">Setor</th>
                  <th scope="col" className="pb-2 pr-3 text-right font-medium">Cotação</th>
                  <th scope="col" className="hidden pb-2 pr-3 text-right font-medium sm:table-cell">Dia</th>
                  <th scope="col" className="hidden pb-2 pr-3 text-right font-medium sm:table-cell">{sort === 'marketcap' ? 'Valor de mercado' : 'Volume no dia'}</th>
                  <th scope="col" className="pb-2 text-right font-medium"><span className="sr-only">Favorito</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => <BrowseRow key={item.symbol} item={item} sort={sort} />)}
              </tbody>
            </table>
          </div>
          {movers && <p className="mt-3 text-xs text-slate-500">Altas e baixas entre os 200 ativos mais negociados do dia (com pelo menos R$ 500 mil negociados), para evitar ativos quase sem negócios.</p>}
          {totalPages > 1 && (
            <nav aria-label="Páginas da lista" className="mt-4 flex items-center justify-between gap-2 text-sm">
              <button type="button" disabled={page <= 1} onClick={() => update({ pagina: page - 1 })} className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40">
                <ChevronLeft size={16} aria-hidden /> Anterior
              </button>
              <span className="text-slate-500">Página {data.page} de {totalPages}</span>
              <button type="button" disabled={page >= totalPages} onClick={() => update({ pagina: page + 1 })} className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40">
                Próxima <ChevronRight size={16} aria-hidden />
              </button>
            </nav>
          )}
        </>
      )}
    </Card>
  )
}

export function MarketPage() {
  return (
    <section className="space-y-6">
      <PageHeader title="Mercado" subtitle="Cotações e dados públicos de ações, fundos imobiliários, ETFs e BDRs da B3" />
      <AssetSearch />
      <Favorites />
      <Browse />
      <MarketWidget />
      <p className="text-xs text-slate-500">
        Dados: <a href="https://brapi.dev" target="_blank" rel="noreferrer" className="underline underline-offset-2">brapi.dev</a> (cotações com atraso de até 30 minutos). Informação, não recomendação de investimento.
      </p>
    </section>
  )
}
