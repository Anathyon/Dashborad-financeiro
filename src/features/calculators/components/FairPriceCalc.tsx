import { useState } from 'react'
import { useQuote } from '@/api/queries'
import { Button, Card, ErrorState, Field, inputClass, NumberField } from '@/components/ui/primitives'
import { savedAtLabel } from '@/lib/dates'
import { formatBRL, formatPct } from '@/lib/format'
import { bazinCeilingPrice, gordonPrice, grahamFairPrice, marginOfSafety } from '../lib/fair-price'
import { Empty, Stats } from './Result'

type Method = 'graham' | 'bazin' | 'gordon'

export function FairPriceCalc() {
  const [method, setMethod] = useState<Method>('graham')
  const [price, setPrice] = useState(NaN)
  const [lpa, setLpa] = useState(NaN)
  const [vpa, setVpa] = useState(NaN)
  const [dps, setDps] = useState(NaN)
  const [minYield, setMinYield] = useState(6)
  const [d1, setD1] = useState(NaN)
  const [k, setK] = useState(12)
  const [g, setG] = useState(4)
  const [ticker, setTicker] = useState('')
  const [lookup, setLookup] = useState('')
  const quote = useQuote(lookup, lookup.length > 0)

  const fair = method === 'graham' ? grahamFairPrice(lpa, vpa) : method === 'bazin' ? bazinCeilingPrice(dps, minYield) : gordonPrice(d1, k, g)
  const margin = fair !== null && price > 0 ? marginOfSafety(fair, price) : null

  const fillPrice = () => {
    if (quote.data) setPrice(Number(quote.data.price.toFixed(2)))
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card title="Método e dados" className="space-y-3">
        <Field label="Método"><select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value as Method)}>
          <option value="graham">Graham — preço justo</option>
          <option value="bazin">Bazin — preço teto por dividendos</option>
          <option value="gordon">Gordon — dividendos crescentes</option>
        </select></Field>

        {method === 'graham' && <><NumberField label="Lucro por ação (LPA)" prefix="R$" value={lpa} onChange={setLpa} /><NumberField label="Valor patrimonial por ação (VPA)" prefix="R$" value={vpa} onChange={setVpa} /></>}
        {method === 'bazin' && <><NumberField label="Dividendos por ação (12 meses)" prefix="R$" value={dps} onChange={setDps} /><NumberField label="Dividend yield mínimo" suffix="%" value={minYield} onChange={setMinYield} /></>}
        {method === 'gordon' && <><NumberField label="Próximo dividendo por ação (D1)" prefix="R$" value={d1} onChange={setD1} /><NumberField label="Retorno exigido (k)" suffix="% a.a." value={k} onChange={setK} /><NumberField label="Crescimento dos dividendos (g)" suffix="% a.a." value={g} onChange={setG} /></>}

        <hr className="border-slate-200" />
        <NumberField label="Cotação atual (opcional)" prefix="R$" value={price} onChange={setPrice} />
        <div className="flex gap-2">
          <input className={`${inputClass} uppercase`} placeholder="Ticker (ex.: PETR4)" value={ticker} onChange={(e) => setTicker(e.target.value)} aria-label="Ticker para buscar cotação" />
          <Button type="button" variant="ghost" onClick={() => { setLookup(ticker.trim()); if (ticker.trim() === lookup && quote.data) fillPrice() }}>Buscar</Button>
        </div>
        {lookup && quote.isFetching && <p className="text-xs text-slate-500">Buscando cotação…</p>}
        {quote.isLoadingError && <ErrorState error={quote.error} compact onRetry={() => quote.refetch()}><p className="mt-1">Você pode digitar a cotação manualmente acima.</p></ErrorState>}
        {quote.data && <p className="text-sm">{quote.data.symbol}: <strong>{formatBRL(quote.data.price)}</strong>{quote.isRefetchError && <span className="text-xs text-slate-500"> (cotação salva {savedAtLabel(quote.dataUpdatedAt)}; não deu para atualizar)</span>} <button type="button" className="ml-2 text-brand-700 underline" onClick={fillPrice}>usar</button></p>}
      </Card>

      <div className="space-y-4 lg:col-span-2">
        {fair === null ? (
          <Empty>
            {method === 'gordon' && k <= g ? 'No modelo de Gordon, o retorno exigido (k) precisa ser maior que o crescimento (g).' : 'Preencha os dados com valores positivos para calcular. Para Graham, empresas com lucro ou patrimônio negativo não se aplicam.'}
          </Empty>
        ) : (
          <Stats items={[
            { label: method === 'bazin' ? 'Preço teto' : 'Preço justo', value: formatBRL(fair), tone: 'good' },
            ...(margin !== null ? [
              { label: 'Margem de segurança', value: formatPct(margin), tone: margin >= 0 ? 'good' as const : 'bad' as const, hint: margin >= 0 ? 'Cotação abaixo do valor estimado' : 'Cotação acima do valor estimado' },
              { label: 'Cotação atual', value: formatBRL(price) },
            ] : []),
          ]} />
        )}
        <Card title="Como funciona">
          <p className="text-sm text-slate-600">
            {method === 'graham' && 'Graham: √(22,5 × LPA × VPA). Estima o preço justo para empresas lucrativas e com patrimônio positivo.'}
            {method === 'bazin' && 'Bazin: dividendos anuais por ação ÷ yield mínimo desejado (clássico: 6%). Mostra o preço máximo para atingir esse yield.'}
            {method === 'gordon' && 'Gordon: D1 ÷ (k − g). Valor presente de dividendos que crescem a uma taxa constante.'}
            {' '}São modelos simplificados — use como um entre vários critérios, nunca isoladamente.
          </p>
        </Card>
      </div>
    </div>
  )
}
