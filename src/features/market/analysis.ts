import type { AssetDetail, CashDividend, ChartRange, IncomeYear, PricePoint } from '@/api/market'
import type { SeriesPoint } from '@/api/bcb'
import { bazinCeilingPrice, grahamFairPrice } from '@/features/calculators/lib/fair-price'
import { addMonthsIso, addYearsIso } from '@/lib/dates'

/**
 * Contas da página de um ativo, todas puras: proventos, rentabilidade, crescimento, liquidez, checklist e preço justo.
 * Frações (0,12 = 12%) em todos os retornos e yields; a tela formata.
 */

/** Proventos que entram no yield. Amortização e restituição de capital devolvem o que foi investido: ficam de fora. */
export const isIncomeDividend = (d: CashDividend) => !/AMORTIZ|RESTITUI|REST CAP/.test(d.type)

/** Soma por ação dos proventos com data-com nos 12 meses até `today` (inclusive). */
export function dividendsPerShare12m(dividends: readonly CashDividend[], today: string): number {
  const from = addYearsIso(today, -1)
  return dividends.filter((d) => isIncomeDividend(d) && d.comDate > from && d.comDate <= today).reduce((s, d) => s + d.rate, 0)
}

export const ratio = (a: number | undefined, b: number | undefined): number | undefined =>
  a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? a / b : undefined

/** Próximos proventos: ainda não pagos (ou sem data de pagamento) e anunciados com data-com recente. */
export function upcomingDividends(dividends: readonly CashDividend[], today: string): CashDividend[] {
  const recent = addMonthsIso(today, -3)
  return dividends
    .filter((d) => (d.paymentDate ? d.paymentDate >= today : d.comDate >= recent))
    .sort((a, b) => (a.paymentDate ?? '9999').localeCompare(b.paymentDate ?? '9999') || a.comDate.localeCompare(b.comDate))
}

export interface YearDividends { year: number; total: number; yield?: number }

/**
 * Proventos por ano (data-com) nos últimos `years` anos, com o yield de cada ano: total ÷ preço de fechamento do
 * ano (no ano corrente, o preço de hoje). `prices`: fechamentos (de preferência mensais) em ordem de data.
 */
export function dividendsByYear(dividends: readonly CashDividend[], prices: readonly PricePoint[], today: string, years = 10): YearDividends[] {
  const current = Number(today.slice(0, 4))
  const first = current - years + 1
  const totals = new Map<number, number>()
  for (const d of dividends) {
    const year = Number(d.comDate.slice(0, 4))
    if (!isIncomeDividend(d) || year < first || year > current || d.comDate > today) continue
    totals.set(year, (totals.get(year) ?? 0) + d.rate)
  }
  const yearEnd = new Map<number, number>()
  for (const p of prices) yearEnd.set(Number(p.date.slice(0, 4)), p.close) // o último ponto de cada ano vence
  const out: YearDividends[] = []
  for (let year = first; year <= current; year++) {
    const total = totals.get(year)
    if (total === undefined) continue
    const price = yearEnd.get(year)
    out.push({ year, total, yield: price && price > 0 ? total / price : undefined })
  }
  return out
}

/**
 * Data em que cada ponto mensal fecha: o candle mensal leva a data do 1º pregão do mês, mas o fechamento é o do fim
 * dele (a véspera do próximo candle; o último fecha hoje).
 */
export function monthlyClosings(points: readonly PricePoint[], today: string): PricePoint[] {
  return points.map((p, i) => {
    const next = points[i + 1]
    if (!next) return { ...p, date: today }
    const d = new Date(`${next.date}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() - 1)
    return { ...p, date: d.toISOString().slice(0, 10) }
  })
}

/** Último ponto até a data (inclusive); undefined quando a série começa depois dela. */
export function pointAt(points: readonly PricePoint[], date: string): PricePoint | undefined {
  let found: PricePoint | undefined
  for (const p of points) {
    if (p.date > date) break
    found = p
  }
  return found
}

const adj = (p: PricePoint) => p.adjClose ?? p.close

/** Retorno entre a data e o último ponto: com proventos reinvestidos (fechamento ajustado) ou só a cotação. */
export function returnSince(points: readonly PricePoint[], from: string, withDividends = true): number | undefined {
  const start = pointAt(points, from)
  const end = points.at(-1)
  if (!start || !end || start === end) return undefined
  const a = withDividends ? adj(start) : start.close
  const b = withDividends ? adj(end) : end.close
  return a > 0 ? b / a - 1 : undefined
}

/** Inflação acumulada (IPCA mensal, em %) dos meses entre as duas datas: do mês de `from` ao anterior ao de `to`. */
export function inflationBetween(ipca: readonly SeriesPoint[], from: string, to: string): number | undefined {
  const start = from.slice(0, 7)
  const end = to.slice(0, 7)
  const months = ipca.filter((p) => p.date.slice(0, 7) >= start && p.date.slice(0, 7) < end)
  if (months.length === 0) return undefined
  return months.reduce((f, p) => f * (1 + p.value / 100), 1) - 1
}

/** Rentabilidade real: o quanto o retorno superou a inflação do período. */
export const realReturn = (nominal: number, inflation: number) => (1 + nominal) / (1 + inflation) - 1

export interface PeriodReturn { months: number; label: string; from: string; nominal?: number; real?: number }

export const RETURN_PERIODS = [
  { months: 1, label: '1 mês' }, { months: 3, label: '3 meses' }, { months: 12, label: '1 ano' },
  { months: 24, label: '2 anos' }, { months: 60, label: '5 anos' }, { months: 120, label: '10 anos' },
] as const

/**
 * Rentabilidade com proventos reinvestidos em cada período. Até 1 ano usa a série diária; acima, os fechamentos
 * mensais. Um mês ou três pela série mensal errariam por até um mês inteiro: sem a diária, ficam vazios (o de 1 ano
 * ainda pode usar a mensal). Sem série que cubra o início do período, o valor fica vazio (o ativo é mais novo).
 */
export function periodReturns(daily: readonly PricePoint[], monthly: readonly PricePoint[], ipca: readonly SeriesPoint[], today: string): PeriodReturn[] {
  return RETURN_PERIODS.map(({ months, label }) => {
    const from = addMonthsIso(today, -months)
    const dailyCovers = daily.length > 0 && daily[0]!.date <= from
    const series = months <= 12 && dailyCovers ? daily : months >= 12 ? monthly : []
    const covers = series.length > 0 && series[0]!.date <= from
    const nominal = covers ? returnSince(series, from) : undefined
    const inflation = nominal === undefined ? undefined : inflationBetween(ipca, from, today)
    return { months, label, from, nominal, real: nominal !== undefined && inflation !== undefined ? realReturn(nominal, inflation) : undefined }
  })
}

/** Quanto valeria hoje um valor investido na data: só pela cotação e com os proventos reinvestidos. */
export function simulateInvestment(points: readonly PricePoint[], amount: number, from: string) {
  const start = pointAt(points, from) ?? points[0]
  const end = points.at(-1)
  if (!start || !end || !(amount > 0) || start.close <= 0) return undefined
  return {
    start,
    priceOnly: amount * (end.close / start.close),
    withDividends: amount * (adj(end) / adj(start)),
  }
}

export interface LatestPrice { price: number; change?: number; date?: string; low?: number; high?: number }

/**
 * Cotação da página do ativo: o último ponto da série diária (cache curto) com a variação contra o pregão anterior e
 * a faixa do período (mínima e máxima de fechamento). Sem a série, a cotação que veio junto com os fundamentos.
 */
export function latestPrice(daily: readonly PricePoint[] | undefined, fallback?: { price: number; changePct: number; time?: string; yearLow?: number; yearHigh?: number }): LatestPrice | undefined {
  const last = daily?.at(-1)
  if (last) {
    const prev = daily!.at(-2)
    let low = last.close
    let high = last.close
    for (const p of daily!) { low = Math.min(low, p.close); high = Math.max(high, p.close) }
    return { price: last.close, change: prev && prev.close > 0 ? last.close / prev.close - 1 : undefined, date: last.date, low, high }
  }
  if (!fallback) return undefined
  return { price: fallback.price, change: fallback.changePct / 100, date: fallback.time?.slice(0, 10), low: fallback.yearLow, high: fallback.yearHigh }
}

/** Crescimento anual composto entre o valor de `years` anos atrás e o último. */
export function cagr(rows: readonly IncomeYear[], field: 'revenue' | 'netIncome', years = 5): number | undefined {
  const last = rows.at(-1)
  if (!last) return undefined
  const first = rows.find((r) => r.year === last.year - years)
  const a = first?.[field]
  const b = last[field]
  if (a === undefined || b === undefined || a <= 0 || b <= 0) return undefined
  return (b / a) ** (1 / years) - 1
}

/** Média diária do volume financeiro (preço × quantidade) na série, em reais. */
export function averageDailyTraded(points: readonly PricePoint[]): number | undefined {
  const traded = points.filter((p) => p.volume !== undefined).map((p) => p.close * p.volume!)
  return traded.length ? traded.reduce((s, v) => s + v, 0) / traded.length : undefined
}

export interface ChecklistItem { label: string; ok: boolean | undefined; detail: string }

/**
 * Critérios clássicos de quem investe a longo prazo, conferidos com os dados disponíveis. `ok: undefined` quando o
 * dado não existe (ex.: bancos não têm dívida líquida). Informativo: não é recomendação.
 */
export function buyAndHoldChecklist(asset: AssetDetail, ctx: { yearly: readonly YearDividends[]; firstTrade?: string; avgTraded?: number; today: string }): ChecklistItem[] {
  const income = asset.income
  const last5 = income.slice(-5)
  const lastYear = income.at(-1)?.year
  const hasFive = last5.length === 5 && last5.every((r) => r.netIncome !== undefined)
  const pastYields = ctx.yearly.filter((y) => y.year < Number(ctx.today.slice(0, 4)) && y.yield !== undefined).slice(-5)
  const avgYield = pastYields.length === 5 ? pastYields.reduce((s, y) => s + y.yield!, 0) / 5 : undefined
  const roe = asset.financial?.roe
  const netDebtToEquity = asset.financial?.netDebtToEquity
  const revenueGrowth = cagr(income, 'revenue')
  const profitGrowth = cagr(income, 'netIncome')
  const years = ctx.firstTrade ? Number(ctx.today.slice(0, 4)) - Number(ctx.firstTrade.slice(0, 4)) : undefined
  return [
    { label: 'Mais de 5 anos na Bolsa', ok: years === undefined ? undefined : years >= 5, detail: ctx.firstTrade ? `Cotações desde ${ctx.firstTrade.slice(0, 4)}` : 'Sem histórico de cotações' },
    { label: 'Lucro em todos os últimos 5 anos', ok: hasFive ? last5.every((r) => r.netIncome! > 0) : undefined, detail: hasFive ? `${last5[0]!.year} a ${lastYear}` : 'Menos de 5 anos de resultados' },
    { label: 'ROE acima de 10%', ok: roe === undefined ? undefined : roe > 0.1, detail: roe === undefined ? 'Sem o dado' : `ROE de ${(roe * 100).toFixed(1).replace('.', ',')}%` },
    { label: 'Dívida líquida menor que o patrimônio', ok: netDebtToEquity === undefined ? undefined : netDebtToEquity < 1, detail: netDebtToEquity === undefined ? 'Não se aplica ou sem o dado (ex.: bancos)' : `Dívida líquida / patrimônio de ${netDebtToEquity.toFixed(2).replace('.', ',')}` },
    { label: 'Proventos acima de 5% ao ano (média de 5 anos)', ok: avgYield === undefined ? undefined : avgYield > 0.05, detail: avgYield === undefined ? 'Menos de 5 anos de proventos' : `Média de ${(avgYield * 100).toFixed(1).replace('.', ',')}% ao ano` },
    { label: 'Receita cresceu nos últimos 5 anos', ok: revenueGrowth === undefined ? undefined : revenueGrowth > 0, detail: revenueGrowth === undefined ? 'Sem 5 anos de receita' : `${(revenueGrowth * 100).toFixed(1).replace('.', ',')}% ao ano` },
    { label: 'Lucro cresceu nos últimos 5 anos', ok: profitGrowth === undefined ? undefined : profitGrowth > 0, detail: profitGrowth === undefined ? 'Sem 5 anos de lucro positivo' : `${(profitGrowth * 100).toFixed(1).replace('.', ',')}% ao ano` },
    { label: 'Liquidez média acima de R$ 2 milhões por dia', ok: ctx.avgTraded === undefined ? undefined : ctx.avgTraded > 2_000_000, detail: ctx.avgTraded === undefined ? 'Sem volume no período' : 'Média do último ano' },
  ]
}

export interface FairValues { graham?: number; bazin?: number }

/** Graham (só ações com lucro e patrimônio positivos) e Bazin (proventos de 12 meses ÷ 6%). */
export function fairValues(eps: number | undefined, bookValuePerShare: number | undefined, dps12m: number, kind: AssetDetail['kind']): FairValues {
  return {
    graham: kind === 'stock' && eps !== undefined && bookValuePerShare !== undefined ? grahamFairPrice(eps, bookValuePerShare) ?? undefined : undefined,
    bazin: bazinCeilingPrice(dps12m) ?? undefined,
  }
}

/**
 * Marcas do eixo no primeiro pregão de cada mês (de cada ano, no histórico completo), no máximo `max` delas: com as
 * marcas automáticas, o mesmo mês aparecia duas vezes ("fev/26 fev/26").
 */
export function axisTicks(points: readonly PricePoint[], range: ChartRange, max = 8): string[] | undefined {
  if (range === '1mo') return undefined
  const size = range === 'max' ? 4 : 7
  const starts = points.filter((p, i) => i === 0 || p.date.slice(0, size) !== points[i - 1]!.date.slice(0, size)).map((p) => p.date)
  const step = Math.ceil(starts.length / max)
  return starts.filter((_, i) => i % step === 0)
}
