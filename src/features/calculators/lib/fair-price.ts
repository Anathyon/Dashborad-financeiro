// Entradas vazias chegam como NaN (campo numérico em branco). `NaN <= 0` é falso, então a checagem
// precisa ser "não é um número positivo" — senão a conta devolve NaN e a tela mostra "R$ NaN".
const positive = (n: number) => Number.isFinite(n) && n > 0

/** Preço justo de Graham: √(22,5 × LPA × VPA). Retorna null se LPA/VPA não forem positivos. */
export function grahamFairPrice(eps: number, bookValuePerShare: number): number | null {
  if (!positive(eps) || !positive(bookValuePerShare)) return null
  return Math.sqrt(22.5 * eps * bookValuePerShare)
}

/** Preço teto de Bazin: dividendo anual por ação ÷ yield mínimo desejado (padrão 6%). */
export function bazinCeilingPrice(annualDividendPerShare: number, minYieldPct = 6): number | null {
  if (!positive(annualDividendPerShare) || !positive(minYieldPct)) return null
  return annualDividendPerShare / (minYieldPct / 100)
}

/** Fórmula de Gordon: D1 ÷ (k − g). Exige k > g. */
export function gordonPrice(nextDividend: number, requiredReturnPct: number, growthPct: number): number | null {
  if (!positive(nextDividend) || !Number.isFinite(requiredReturnPct) || !Number.isFinite(growthPct)) return null
  const k = requiredReturnPct / 100
  const g = growthPct / 100
  if (k <= g) return null
  return nextDividend / (k - g)
}

/** Margem de segurança em % (positiva = preço abaixo do justo). */
export const marginOfSafety = (fair: number, price: number) => ((fair - price) / fair) * 100
