// signDisplay 'negative' evita "-0,00" quando um valor negativo minúsculo arredonda para zero.
const nf = (opts: Intl.NumberFormatOptions) => new Intl.NumberFormat('pt-BR', { signDisplay: 'negative', ...opts })

const brl = nf({ style: 'currency', currency: 'BRL' })
const compact = nf({ notation: 'compact', maximumFractionDigits: 1 })
const quantity = nf({ maximumFractionDigits: 8 })
const pctByDigits = new Map<number, Intl.NumberFormat>()

/** "R$ 1.234,56". Valores inválidos (NaN/Infinity) viram "—" em vez de "R$ NaN". */
export const formatBRL = (v: number) => (Number.isFinite(v) ? brl.format(v) : '—')

/** "12,35%" (com separador de milhar quando preciso). Valores inválidos viram "—". */
export function formatPct(v: number, digits = 2) {
  if (!Number.isFinite(v)) return '—'
  let f = pctByDigits.get(digits)
  if (!f) {
    f = nf({ minimumFractionDigits: digits, maximumFractionDigits: digits })
    pctByDigits.set(digits, f)
  }
  return `${f.format(v)}%`
}

/** Quantidade de um ativo: "1.250", "0,015" (até 8 casas, como as corretoras de cripto). Inválido vira "—". */
export const formatQuantity = (v: number) => (Number.isFinite(v) ? quantity.format(v) : '—')

/** "1,2 mil", "3 mi" — para eixos de gráfico, onde "0.075k" ficaria ilegível. */
export const formatCompact = (v: number) => (Number.isFinite(v) ? compact.format(v) : '—')

const count = nf({ maximumFractionDigits: 0 })
/** "1 lançamento", "3 lançamentos", "1.200 lançamentos". */
export const plural = (n: number, one: string, many: string) => `${count.format(n)} ${n === 1 ? one : many}`
