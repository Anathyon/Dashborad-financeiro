import { assetCurrency, assetKey, type AssetClass, type Indexer, type Investment } from '@/db'
import { fromCents, mulMoney, roundMoney, sumMoney, toCents } from '@/lib/money'

/** Quantidades fracionadas (cripto, até 8 casas) também acumulam ruído de ponto flutuante: 0,1 + 0,2 = 0,30000000000000004. */
const roundQuantity = (q: number) => Math.round(q * 1e8) / 1e8

/** Documentos antigos não têm `kind`: eram todos compras. */
export const operationKind = (op: Investment) => op.kind ?? 'buy'

/**
 * Valores de uma operação. `native` fica na moeda do ativo; `brl` em reais (no exterior, convertido pela cotação do
 * dólar na data da operação). Na compra as taxas somam ao custo; na venda saem do valor recebido.
 */
export function operationValues(op: Investment) {
  const kind = operationKind(op)
  const gross = mulMoney(op.quantity, op.averagePrice)
  const fees = roundMoney(op.fees ?? 0)
  const native = kind === 'buy' ? sumMoney([gross, fees]) : sumMoney([gross, -fees])
  const fx = op.assetClass === 'foreign' ? (op.fxRate ?? NaN) : 1
  const brl = (v: number) => (fx === 1 ? v : roundMoney(v * fx))
  return { kind, gross, fees, native, brl: brl(native), grossBrl: brl(gross) }
}

export interface FixedTerms {
  indexer: Indexer
  rate: number
  maturityDate?: string
  taxExempt: boolean
}

/** Uma compra ainda em carteira, com o custo já reduzido pelas vendas (base da estimativa da renda fixa). */
export interface OpenBuy {
  date: string
  cost: number
}

/** Todas as operações do mesmo ativo somadas: quantidade em carteira, custo médio e resultado das vendas. */
export interface Position {
  key: string
  ticker: string
  assetClass: AssetClass
  currency: 'BRL' | 'USD'
  quantity: number
  /** custo do que está em carteira, em reais (compras + taxas, menos o custo médio do que foi vendido) */
  cost: number
  /** o mesmo custo na moeda do ativo (igual a `cost` para ativos em reais) */
  nativeCost: number
  /** preço médio na moeda do ativo, já com as taxas */
  averagePrice: number
  /** resultado das vendas (valor recebido − custo médio do que saiu), em reais */
  realized: number
  /** todas as operações do ativo, na ordem em que aconteceram */
  lots: Investment[]
  openBuys: OpenBuy[]
  /** condições da renda fixa (da compra mais recente que as informou) */
  fixed?: FixedTerms
}

export interface Sale {
  id: string
  key: string
  ticker: string
  assetClass: AssetClass
  date: string
  /** quantidade vendida que existia na carteira */
  quantity: number
  /** valor de venda bruto em reais (o "valor de alienação" que conta para as isenções do IR) */
  gross: number
  /** valor recebido, já sem as taxas */
  proceeds: number
  /** custo médio da quantidade vendida */
  cost: number
  result: number
  /** quanto a venda passou do que havia na carteira naquela data (digitação errada ou compra faltando) */
  excess: number
}

export interface Ledger {
  /** posições abertas, maiores primeiro */
  positions: Position[]
  /** ativos vendidos por completo (só o resultado realizado interessa) */
  closed: Position[]
  sales: Sale[]
  realized: number
}

const kindRank = (op: Investment) => (operationKind(op) === 'buy' ? 0 : 1)

/**
 * Ordem das operações: por data; no mesmo dia, compras antes das vendas (uma venda digitada antes da compra do
 * mesmo dia não pode parecer maior que a posição); depois na ordem em que foram registradas.
 */
export const operationOrder = (a: Investment, b: Investment) =>
  a.purchaseDate.localeCompare(b.purchaseDate) || kindRank(a) - kindRank(b) || (a.createdAt ?? 0) - (b.createdAt ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Reduz cada compra em aberto na mesma proporção, em centavos exatos (a soma continua igual ao custo da posição). */
function scaleBuys(buys: OpenBuy[], targetCost: number): OpenBuy[] {
  const total = toCents(sumMoney(buys.map((b) => b.cost)))
  const target = toCents(targetCost)
  if (target <= 0 || total <= 0) return []
  let left = target
  return buys.map((b, i) => {
    const cents = i === buys.length - 1 ? left : Math.round((toCents(b.cost) * target) / total)
    left -= cents
    return { date: b.date, cost: fromCents(cents) }
  })
}

/** Aplica operações uma a uma. Serve para a carteira de hoje, a de uma data passada e a evolução mês a mês. */
export function createLedger() {
  const map = new Map<string, Position>()
  const sales: Sale[] = []

  function apply(op: Investment) {
    const ticker = op.ticker.trim().toUpperCase()
    const key = assetKey(op.assetClass, ticker)
    let p = map.get(key)
    if (!p) {
      p = { key, ticker, assetClass: op.assetClass, currency: assetCurrency(op.assetClass), quantity: 0, cost: 0, nativeCost: 0, averagePrice: 0, realized: 0, lots: [], openBuys: [] }
      map.set(key, p)
    }
    p.lots.push(op)
    const v = operationValues(op)

    if (v.kind === 'buy') {
      p.quantity = roundQuantity(p.quantity + op.quantity)
      p.cost = sumMoney([p.cost, v.brl])
      p.nativeCost = sumMoney([p.nativeCost, v.native])
      p.openBuys.push({ date: op.purchaseDate, cost: v.brl })
      if (op.assetClass === 'fixed-income' && op.indexer) {
        p.fixed = { indexer: op.indexer, rate: op.rate ?? (op.indexer === 'pre' ? 0 : 100), maturityDate: op.maturityDate, taxExempt: op.taxExempt === true }
      }
    } else {
      const sold = Math.min(op.quantity, p.quantity)
      const all = sold === p.quantity
      const fraction = p.quantity > 0 ? sold / p.quantity : 0
      const costOut = all ? p.cost : roundMoney(p.cost * fraction)
      const nativeOut = all ? p.nativeCost : roundMoney(p.nativeCost * fraction)
      // venda maior que a posição: só a parte que existia entra no resultado
      const share = sold / op.quantity
      const proceeds = share === 1 ? v.brl : roundMoney(v.brl * share)
      const gross = share === 1 ? v.grossBrl : roundMoney(v.grossBrl * share)
      p.quantity = roundQuantity(p.quantity - sold)
      p.cost = all ? 0 : sumMoney([p.cost, -costOut])
      p.nativeCost = all ? 0 : sumMoney([p.nativeCost, -nativeOut])
      p.openBuys = scaleBuys(p.openBuys, p.cost)
      const result = sumMoney([proceeds, -costOut])
      p.realized = sumMoney([p.realized, result])
      sales.push({ id: op.id, key, ticker, assetClass: op.assetClass, date: op.purchaseDate, quantity: sold, gross, proceeds, cost: costOut, result, excess: roundQuantity(op.quantity - sold) })
    }
    p.averagePrice = p.quantity > 0 ? p.nativeCost / p.quantity : 0
  }

  function snapshot(): Ledger {
    const all = [...map.values()].map((p) => ({ ...p, lots: [...p.lots], openBuys: [...p.openBuys] }))
    return {
      positions: all.filter((p) => p.quantity > 0).sort((a, b) => b.cost - a.cost),
      closed: all.filter((p) => p.quantity <= 0),
      sales: [...sales],
      realized: sumMoney(all.map((p) => p.realized)),
    }
  }

  /** Custo das posições abertas agora (mais barato que um snapshot completo, para a evolução mês a mês). */
  const openCost = () => sumMoney([...map.values()].map((p) => p.cost))

  return { apply, snapshot, openCost }
}

/** A carteira depois de todas as operações até `asOf` (inclusive; sem data, todas). */
export function buildLedger(ops: Investment[], asOf?: string): Ledger {
  const ledger = createLedger()
  for (const op of ops.filter((o) => !asOf || o.purchaseDate <= asOf).sort(operationOrder)) ledger.apply(op)
  return ledger.snapshot()
}

/** Só as posições abertas (atalho para quem não precisa das vendas). */
export const buildPositions = (ops: Investment[]) => buildLedger(ops).positions

/** Custo da carteira no fim de cada mês (chave yyyy-MM, em ordem crescente). */
export function costByMonth(ops: Investment[], months: string[]): Map<string, number> {
  const sorted = [...ops].sort(operationOrder)
  const ledger = createLedger()
  const out = new Map<string, number>()
  let i = 0
  for (const month of [...months].sort()) {
    const end = `${month}-31` // compara como texto: qualquer dia do mês é ≤ "yyyy-MM-31"
    while (i < sorted.length && sorted[i]!.purchaseDate <= end) ledger.apply(sorted[i++]!)
    out.set(month, ledger.openCost())
  }
  return out
}

export type PriceSource = 'quote' | 'manual' | 'estimate' | 'cost'

export const PRICE_SOURCE_LABELS: Record<PriceSource, string> = {
  quote: 'cotação',
  manual: 'preço informado',
  estimate: 'estimativa',
  cost: 'pelo custo',
}

export interface MarkInput {
  /** cotação automática em reais por unidade */
  quote?: number
  /** preço informado à mão, na moeda do ativo */
  manual?: number
  /** valor estimado da posição inteira em reais (renda fixa) */
  estimate?: number
  /** reais por dólar hoje (ativos no exterior) */
  usd?: number
}

const finite = (n: number | undefined): n is number => n !== undefined && Number.isFinite(n)

/** De onde vem o valor de uma posição: cotação > preço informado > estimativa > custo (o primeiro disponível). */
export function markPosition(p: Position, input: MarkInput): { value: number; source: PriceSource } {
  if (finite(input.quote)) return { value: mulMoney(input.quote, p.quantity), source: 'quote' }
  if (finite(input.manual)) {
    const native = mulMoney(input.manual, p.quantity)
    const value = p.currency === 'USD' ? (finite(input.usd) ? roundMoney(native * input.usd) : NaN) : native
    if (Number.isFinite(value)) return { value, source: 'manual' }
  }
  if (finite(input.estimate)) return { value: input.estimate, source: 'estimate' }
  return { value: p.cost, source: 'cost' }
}

export interface Valuation {
  /** valor de mercado quando há preço; senão o custo (melhor estimativa disponível) */
  value: number
  result: number
  /** null quando o valor é o próprio custo: um "resultado" de 0% seria enganoso */
  resultPct: number | null
  priced: boolean
  source: PriceSource
}

export function valuePosition(p: Position, input: MarkInput = {}): Valuation {
  const { value, source } = markPosition(p, input)
  const priced = source !== 'cost'
  return {
    value,
    result: roundMoney(value - p.cost),
    resultPct: priced && p.cost > 0 ? ((value - p.cost) / p.cost) * 100 : null,
    priced,
    source,
  }
}

export interface AllocationSlice {
  assetClass: AssetClass
  value: number
  /** % do total */
  share: number
}

/** Participação de cada classe de ativo no valor total da carteira (maiores primeiro). */
export function allocationByClass(rows: { assetClass: AssetClass; value: number }[]): AllocationSlice[] {
  const byClass = new Map<AssetClass, number>()
  for (const r of rows) byClass.set(r.assetClass, sumMoney([byClass.get(r.assetClass) ?? 0, r.value]))
  const total = sumMoney(byClass.values())
  return [...byClass.entries()]
    .map(([assetClass, value]) => ({ assetClass, value, share: total > 0 ? (value / total) * 100 : 0 }))
    .sort((a, b) => b.value - a.value)
}
