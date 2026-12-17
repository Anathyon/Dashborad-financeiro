import type { Dividend, Investment } from '@/db'
import { roundMoney, sumMoney } from '@/lib/money'
import { operationValues } from './positions'
import type { Factor } from './rates'

/** Dinheiro que entrou (+, compras) ou saiu (−, vendas e proventos) da carteira numa data, em reais. */
export interface Flow {
  date: string
  amount: number
}

/**
 * Os fluxos da carteira. Proventos contam como saída: o dinheiro foi para a conta (se for reinvestido, a nova compra
 * entra como aporte). Assim a comparação é justa: o índice recebe os mesmos aportes e sofre as mesmas retiradas.
 */
export function portfolioFlows(ops: Investment[], dividends: Dividend[] = []): Flow[] {
  const flows: Flow[] = ops.map((op) => {
    const v = operationValues(op)
    return { date: op.purchaseDate, amount: v.kind === 'buy' ? v.brl : -v.brl }
  })
  for (const d of dividends) flows.push({ date: d.date, amount: -d.amount })
  return flows.filter((f) => Number.isFinite(f.amount)).sort((a, b) => a.date.localeCompare(b.date))
}

/**
 * Quanto a carteira valeria hoje se cada aporte tivesse ido para o índice e cada retirada tivesse saído dele.
 * null quando faltam dados do índice para alguma data.
 */
export function benchmarkValue(flows: Flow[], factor: Factor, today: string): number | null {
  let total = 0
  for (const f of flows) {
    const k = factor(f.date, today)
    if (!Number.isFinite(k)) return null
    total += f.amount * k
  }
  return roundMoney(total)
}

/** Resumo do que a carteira já fez: aportes, retiradas e o ganho total (inclui vendas e proventos). */
export function flowSummary(flows: Flow[], currentValue: number) {
  const invested = sumMoney(flows.filter((f) => f.amount > 0).map((f) => f.amount))
  const withdrawn = sumMoney(flows.filter((f) => f.amount < 0).map((f) => -f.amount))
  return { invested, withdrawn, gain: sumMoney([currentValue, withdrawn, -invested]) }
}

/** Primeira data dos fluxos (de onde as séries dos índices precisam começar). */
export const firstFlowDate = (flows: Flow[]) => flows[0]?.date
