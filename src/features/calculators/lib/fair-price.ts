/** Preço justo de Graham: √(22,5 × LPA × VPA). Retorna null se LPA/VPA ≤ 0. */
export function grahamFairPrice(eps: number, bookValuePerShare: number): number | null {
  if (eps <= 0 || bookValuePerShare <= 0) return null
  return Math.sqrt(22.5 * eps * bookValuePerShare)
}

/** Preço teto de Bazin: dividendo anual por ação ÷ yield mínimo desejado (padrão 6%). */
export function bazinCeilingPrice(annualDividendPerShare: number, minYieldPct = 6): number | null {
  if (annualDividendPerShare <= 0 || minYieldPct <= 0) return null
  return annualDividendPerShare / (minYieldPct / 100)
}

/** Fórmula de Gordon: D1 ÷ (k − g). Exige k > g. */
export function gordonPrice(nextDividend: number, requiredReturnPct: number, growthPct: number): number | null {
  const k = requiredReturnPct / 100
  const g = growthPct / 100
  if (k <= g || nextDividend <= 0) return null
  return nextDividend / (k - g)
}

/** Margem de segurança em % (positiva = preço abaixo do justo). */
export const marginOfSafety = (fair: number, price: number) => ((fair - price) / fair) * 100
