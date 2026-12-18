import type { ReactNode } from 'react'
import type { AssetDetail } from '@/api/market'
import { Card } from '@/components/ui/primitives'
import { brDate } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { cagr, ratio } from './analysis'
import { capitalize, formatBigBRL, formatCnpj, formatFraction, formatInteger, formatMultiple } from './format'
import { Metric } from './parts'

interface Item { label: string; value: ReactNode; help?: string }

function Group({ title, items }: { title: string; items: Item[] }) {
  const shown = items.filter((i) => i.value !== '—')
  if (shown.length === 0) return null
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-slate-700">{title}</h3>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {shown.map((i) => <Metric key={i.label} label={i.label} value={i.value} help={i.help} />)}
      </dl>
    </div>
  )
}

/** Indicadores de uma ação, agrupados como costumam ser lidos. Os que faltam no provedor não aparecem. */
export function StockIndicators({ asset, price, dps12m, avgTraded }: { asset: AssetDetail; price?: number; dps12m: number; avgTraded?: number }) {
  const s = asset.stats ?? {}
  const f = asset.financial ?? {}
  const pe = price !== undefined ? ratio(price, s.eps) : s.trailingPE
  const pb = price !== undefined ? ratio(price, s.bookValuePerShare) : s.priceToBook
  const marketCap = price !== undefined && s.sharesOutstanding ? price * s.sharesOutstanding : s.marketCap
  const lastIncome = asset.income.at(-1)
  const ebit = lastIncome?.ebit

  return (
    <Card title="Indicadores">
      <div className="space-y-5">
        <Group title="Valuation" items={[
          { label: 'P/L', value: pe !== undefined && pe > 0 ? formatMultiple(pe) : pe !== undefined ? 'Negativo' : '—', help: 'Preço ÷ lucro por ação dos últimos 12 meses: em quantos anos o lucro atual "pagaria" a ação. Negativo quando a empresa teve prejuízo.' },
          { label: 'P/VP', value: formatMultiple(pb), help: 'Preço ÷ valor patrimonial por ação. Abaixo de 1, a Bolsa paga menos que o patrimônio contábil.' },
          { label: 'Dividend yield', value: price ? formatFraction(dps12m / price) : '—', help: 'Proventos por ação dos últimos 12 meses ÷ cotação atual.' },
          { label: 'EV/EBITDA', value: formatMultiple(s.evToEbitda), help: 'Valor da firma (valor de mercado + dívida líquida) ÷ EBITDA. Compara empresas com dívidas diferentes.' },
          { label: 'EV/EBIT', value: formatMultiple(s.evToEbit), help: 'Valor da firma ÷ lucro operacional (EBIT).' },
          { label: 'P/Receita (PSR)', value: formatMultiple(ratio(marketCap, f.revenue)), help: 'Valor de mercado ÷ receita dos últimos 12 meses.' },
          { label: 'P/EBIT', value: formatMultiple(ratio(marketCap, ebit)), help: 'Valor de mercado ÷ EBIT do último ano.' },
          { label: 'LPA', value: s.eps === undefined ? '—' : formatBRL(s.eps), help: 'Lucro por ação dos últimos 12 meses.' },
          { label: 'VPA', value: s.bookValuePerShare === undefined ? '—' : formatBRL(s.bookValuePerShare), help: 'Valor patrimonial por ação: patrimônio líquido ÷ número de ações.' },
        ]} />
        <Group title="Rentabilidade e margens" items={[
          { label: 'ROE', value: formatFraction(f.roe), help: 'Retorno sobre o patrimônio: lucro ÷ patrimônio líquido. Mede quanto a empresa ganha com o dinheiro dos sócios.' },
          { label: 'ROIC', value: formatFraction(f.roic), help: 'Retorno sobre o capital investido (dos sócios e da dívida).' },
          { label: 'ROA', value: formatFraction(f.roa), help: 'Retorno sobre os ativos: lucro ÷ ativos totais.' },
          { label: 'Margem bruta', value: formatFraction(f.grossMargin), help: 'Lucro bruto ÷ receita.' },
          { label: 'Margem EBITDA', value: formatFraction(f.ebitdaMargin), help: 'EBITDA ÷ receita.' },
          { label: 'Margem operacional', value: formatFraction(f.operatingMargin), help: 'Lucro operacional ÷ receita.' },
          { label: 'Margem líquida', value: formatFraction(f.profitMargin), help: 'Lucro líquido ÷ receita.' },
        ]} />
        <Group title="Endividamento e liquidez" items={[
          { label: 'Dív. líquida/Patrimônio', value: formatMultiple(f.netDebtToEquity), help: '(Dívida bruta − caixa) ÷ patrimônio líquido. Negativo: a empresa tem mais caixa que dívida.' },
          { label: 'Dív. líquida/EBITDA', value: formatMultiple(f.netDebtToEbitda), help: 'Em quantos anos de EBITDA a dívida líquida seria paga. Negativo: caixa maior que a dívida.' },
          { label: 'Dív. bruta/Patrimônio', value: formatMultiple(f.debtToEquity), help: 'Dívida total ÷ patrimônio líquido.' },
          { label: 'Liquidez corrente', value: formatMultiple(f.currentRatio), help: 'Ativo circulante ÷ passivo circulante: acima de 1, o que vence em 12 meses está coberto.' },
          { label: 'Liquidez seca', value: formatMultiple(f.quickRatio), help: 'Como a liquidez corrente, mas sem os estoques.' },
          { label: 'Caixa', value: formatBigBRL(f.totalCash) },
          { label: 'Dívida bruta', value: formatBigBRL(f.totalDebt) },
        ]} />
        <Group title="Crescimento" items={[
          { label: 'Receita (5 anos)', value: formatFraction(cagr(asset.income, 'revenue')), help: 'Crescimento anual composto (CAGR) da receita nos últimos 5 anos de balanço.' },
          { label: 'Lucro (5 anos)', value: formatFraction(cagr(asset.income, 'netIncome')), help: 'CAGR do lucro líquido nos últimos 5 anos. Fica vazio se algum dos extremos teve prejuízo.' },
          { label: 'Receita (último trimestre)', value: formatFraction(f.revenueGrowth), help: 'Variação da receita do último trimestre contra o mesmo trimestre do ano anterior.' },
          { label: 'Lucro (último trimestre)', value: formatFraction(f.earningsGrowth), help: 'Variação do lucro do último trimestre contra o mesmo trimestre do ano anterior.' },
        ]} />
        <Group title="Tamanho e negociação" items={[
          { label: 'Valor de mercado', value: formatBigBRL(marketCap) },
          { label: 'Valor da firma (EV)', value: formatBigBRL(s.enterpriseValue), help: 'Valor de mercado + dívida líquida.' },
          { label: 'Patrimônio líquido', value: formatBigBRL(s.bookValuePerShare !== undefined && s.sharesOutstanding ? s.bookValuePerShare * s.sharesOutstanding : undefined) },
          { label: 'Receita (12 meses)', value: formatBigBRL(f.revenue) },
          { label: 'Lucro (12 meses)', value: formatBigBRL(s.netIncome) },
          { label: 'Ações', value: formatInteger(s.sharesOutstanding) },
          { label: 'Free float', value: formatFraction(ratio(s.floatShares, s.sharesOutstanding), 1), help: 'Parte das ações que circula livremente na Bolsa (fora do bloco de controle).' },
          { label: 'Liquidez média diária', value: formatBigBRL(avgTraded), help: 'Média do volume financeiro negociado por dia no último ano.' },
          { label: 'Beta', value: formatMultiple(s.beta), help: 'Quanto a ação costuma oscilar em relação ao mercado: 1 acompanha, acima de 1 oscila mais.' },
        ]} />
      </div>
    </Card>
  )
}

/** Indicadores de um fundo imobiliário (informe mensal na CVM, via provedor). */
export function FiiIndicators({ asset, price, dps12m, avgTraded }: { asset: AssetDetail; price?: number; dps12m: number; avgTraded?: number }) {
  const fii = asset.fii ?? {}
  const pvp = price !== undefined ? ratio(price, fii.navPerShare) ?? fii.priceToNav : fii.priceToNav
  return (
    <Card title="Indicadores do fundo">
      <div className="space-y-5">
        <Group title="Preço e rendimento" items={[
          { label: 'P/VP', value: formatMultiple(pvp), help: 'Cotação ÷ valor patrimonial por cota. Abaixo de 1, a cota está sendo negociada por menos que o patrimônio do fundo.' },
          { label: 'Dividend yield (12 meses)', value: price ? formatFraction(dps12m / price) : formatFraction(fii.dy12m), help: 'Rendimentos por cota dos últimos 12 meses ÷ cotação atual.' },
          { label: 'Yield do último mês', value: formatFraction(fii.dy1m), help: 'Último rendimento ÷ cota, segundo o informe mensal.' },
          { label: 'Valor patrimonial por cota', value: fii.navPerShare === undefined ? '—' : formatBRL(fii.navPerShare) },
          { label: 'Rentabilidade patrimonial (mês)', value: formatFraction(fii.monthlyReturn), help: 'Variação do patrimônio por cota mais os rendimentos no mês do informe.' },
          { label: 'Liquidez média diária', value: formatBigBRL(avgTraded) },
        ]} />
        <Group title="Fundo" items={[
          { label: 'Patrimônio líquido', value: formatBigBRL(fii.equity) },
          { label: 'Ativos totais', value: formatBigBRL(fii.totalAssets) },
          { label: 'Cotistas', value: formatInteger(fii.investors) },
          { label: 'Cotas emitidas', value: formatInteger(fii.shares) },
          { label: 'Vacância física', value: formatFraction(fii.vacancy, 1), help: 'Parte da área dos imóveis que está desocupada.' },
          { label: 'Imóveis', value: formatInteger(fii.properties) },
        ]} />
        <Group title="Cadastro" items={[
          { label: 'Segmento', value: capitalize(fii.segment) },
          { label: 'Tipo', value: capitalize(fii.type) },
          { label: 'Gestão', value: capitalize(fii.management) },
          { label: 'Mandato', value: capitalize(fii.mandate) },
          { label: 'Administrador', value: fii.administrator ?? '—' },
          { label: 'CNPJ', value: formatCnpj(fii.cnpj) },
        ]} />
      </div>
      {fii.asOf && <p className="mt-4 text-xs text-slate-500">Informe mensal de referência: {brDate(fii.asOf)}.</p>}
    </Card>
  )
}
