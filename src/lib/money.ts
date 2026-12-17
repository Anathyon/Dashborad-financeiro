/**
 * Dinheiro em centavos inteiros.
 *
 * Somar reais como `number` acumula erro de ponto flutuante (0,1 + 0,2 = 0,30000000000000004) e, depois de
 * milhares de lançamentos, o total deixa de bater com o extrato. O banco continua guardando reais (nenhum dado
 * existente precisa de migração); toda soma e todo produto passam por centavos inteiros antes de voltar a reais.
 */
export type Currency = 'BRL' | 'USD' | 'EUR'
export const CURRENCIES = ['BRL', 'USD', 'EUR'] as const satisfies readonly Currency[]
export const CURRENCY_LABELS: Record<Currency, string> = { BRL: 'Real (R$)', USD: 'Dólar (US$)', EUR: 'Euro (€)' }

/** Arredonda para o inteiro mais próximo, empates para longe do zero (−2,5 → −3), como na contabilidade. */
const roundHalfAway = (n: number) => Math.sign(n) * Math.round(Math.abs(n))

/**
 * Reais → centavos inteiros. O `toPrecision(15)` descarta o ruído do ponto flutuante antes de arredondar
 * (1,005 × 100 dá 100,49999999999999, mas o valor digitado era 1,005 e deve virar 101).
 */
export const toCents = (reais: number) => roundHalfAway(Number((reais * 100).toPrecision(15)))
export const fromCents = (cents: number) => cents / 100

/**
 * O valor tem no máximo 2 casas decimais? A tolerância absorve o erro de ponto flutuante (0,1 + 0,2 = 0,30000000000000004)
 * e cresce com a grandeza: perto de R$ 1 bilhão o próprio produto n × 100 já erra em ~1e-5, mais que um piso fixo.
 */
export const hasAtMostCents = (reais: number) => {
  const cents = reais * 100
  return Math.abs(Math.round(cents) - cents) <= Math.max(1e-6, Math.abs(cents) * 4 * Number.EPSILON)
}

/** Arredonda um valor em reais para centavos. */
export const roundMoney = (reais: number) => fromCents(toCents(reais))

/** Soma em centavos inteiros e devolve reais. Valores não finitos viram NaN (nunca um total enganoso). */
export function sumMoney(values: Iterable<number>): number {
  let cents = 0
  for (const v of values) cents += toCents(v)
  return fromCents(cents)
}

/** Quantidade × preço arredondado para centavos: o financeiro da operação, como a corretora o lança. */
export const mulMoney = (quantity: number, price: number) => roundMoney(quantity * price)

/** Divide um total em parcelas de centavos exatos; as primeiras absorvem o resto (100 ÷ 3 = 33,34 + 33,33 + 33,33). */
export function splitMoney(total: number, parts: number): number[] {
  if (!Number.isInteger(parts) || parts < 1) throw new RangeError('parts deve ser um inteiro ≥ 1')
  const cents = toCents(total)
  const base = Math.trunc(cents / parts)
  const remainder = cents - base * parts
  return Array.from({ length: parts }, (_, i) => fromCents(base + (i < Math.abs(remainder) ? Math.sign(remainder) : 0)))
}

const formatters = new Map<Currency, Intl.NumberFormat>()
/** "R$ 1.234,56", "US$ 1.234,56" ou "€ 1.234,56". Valores inválidos viram "—". */
export function formatMoney(value: number, currency: Currency = 'BRL'): string {
  if (!Number.isFinite(value)) return '—'
  let f = formatters.get(currency)
  if (!f) {
    // signDisplay 'negative' evita "-0,00" quando um valor negativo minúsculo arredonda para zero.
    f = new Intl.NumberFormat('pt-BR', { style: 'currency', currency, signDisplay: 'negative' })
    formatters.set(currency, f)
  }
  return f.format(value)
}

/** Converte `value` da moeda `from` para reais usando as cotações (BRL por unidade da moeda). */
export function toBrl(value: number, from: Currency, ratesToBrl: Partial<Record<Currency, number>>): number {
  if (from === 'BRL') return value
  const rate = ratesToBrl[from]
  return rate !== undefined && Number.isFinite(rate) ? roundMoney(value * rate) : NaN
}
