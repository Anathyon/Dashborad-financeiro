import { addMonths, format, lastDayOfMonth, parseISO } from 'date-fns'
import { ASSET_CLASS_LABELS, type AssetClass, type Dividend, type Investment } from '@/db'
import { brDate } from '@/lib/dates'
import { formatBRL, formatQuantity } from '@/lib/format'
import { formatMoney, roundMoney, sumMoney } from '@/lib/money'
import { buildLedger, type Position, type Sale } from './positions'

/*
 * Apoio ao Imposto de Renda. TUDO AQUI É ESTIMATIVA: as regras mudam e têm exceções (day trade, ETFs, units,
 * IRRF de 0,005%, ganhos no exterior). A tela mostra o aviso "confira a regra vigente" junto de cada número.
 *
 * Regras usadas (vigentes em dez/2026; a MP 1.303/2025 perdeu a validade e não mudou nada disto):
 * - Ações (operações comuns): isentas no mês em que o total vendido for até R$ 20 mil; senão 15% sobre o lucro.
 * - FII: 20% sobre o lucro, sem isenção. Prejuízo de ações só compensa ações; de FII, só FII.
 * - Cripto: isenta no mês em que o total vendido for até R$ 35 mil; senão 15% a 22,5% conforme o ganho. Sem compensação.
 * - DARF 6015 (ações e FII) e 4600 (cripto), até o último dia útil do mês seguinte; abaixo de R$ 10 acumula.
 * - Dividendos (Lei 15.270/2025): retenção de 10% quando uma mesma empresa paga mais de R$ 50 mil no mês à mesma pessoa.
 */
export const TAX_RULES = {
  stockExemptSales: 20_000,
  stockPct: 15,
  fiiPct: 20,
  cryptoExemptSales: 35_000,
  cryptoBrackets: [[5_000_000, 15], [10_000_000, 17.5], [30_000_000, 20], [Infinity, 22.5]] as const,
  minDarf: 10,
  largeDividend: 50_000,
  largeDividendPct: 10,
} as const

export type TaxBucket = 'stock' | 'fii' | 'crypto'

export const TAX_BUCKET_LABELS: Record<TaxBucket, string> = { stock: 'Ações', fii: 'FII', crypto: 'Cripto' }

export const DARF_CODE: Record<TaxBucket, '6015' | '4600'> = { stock: '6015', fii: '6015', crypto: '4600' }

const bucketOf = (c: AssetClass): TaxBucket | null => (c === 'stock' || c === 'fii' || c === 'crypto' ? c : null)

/** Alíquota progressiva por faixas (cada faixa só incide sobre a parte do ganho dentro dela). */
export function progressiveTax(gain: number, brackets: readonly (readonly [number, number])[] = TAX_RULES.cryptoBrackets): number {
  let tax = 0
  let floor = 0
  for (const [limit, pct] of brackets) {
    const slice = Math.min(gain, limit) - floor
    if (slice <= 0) break
    tax += (slice * pct) / 100
    floor = limit
  }
  return roundMoney(tax)
}

export interface MonthTax {
  /** yyyy-MM */
  month: string
  bucket: TaxBucket
  /** total vendido no mês (valor de alienação) */
  sales: number
  /** soma dos resultados das vendas */
  result: number
  exempt: boolean
  /** prejuízo de meses anteriores abatido neste mês */
  lossUsed: number
  /** prejuízo acumulado que sobra para os próximos meses */
  lossAfter: number
  base: number
  tax: number
}

const BUCKET_ORDER: TaxBucket[] = ['stock', 'fii', 'crypto']

/** Imposto mês a mês sobre as vendas de ações, FII e cripto (outras classes têm regras próprias: veja a tela). */
export function monthlyTax(sales: Sale[]): MonthTax[] {
  const groups = new Map<string, { month: string; bucket: TaxBucket; sales: number; result: number }>()
  for (const s of sales) {
    const bucket = bucketOf(s.assetClass)
    if (!bucket || s.quantity <= 0) continue
    const month = s.date.slice(0, 7)
    const key = `${month}|${bucket}`
    const g = groups.get(key) ?? { month, bucket, sales: 0, result: 0 }
    g.sales = sumMoney([g.sales, s.gross])
    g.result = sumMoney([g.result, s.result])
    groups.set(key, g)
  }
  const ordered = [...groups.values()].sort((a, b) => a.month.localeCompare(b.month) || BUCKET_ORDER.indexOf(a.bucket) - BUCKET_ORDER.indexOf(b.bucket))

  const loss: Record<'stock' | 'fii', number> = { stock: 0, fii: 0 }
  return ordered.map((g) => {
    if (g.bucket === 'crypto') {
      const exempt = g.sales <= TAX_RULES.cryptoExemptSales
      const base = exempt || g.result <= 0 ? 0 : g.result
      return { ...g, exempt, lossUsed: 0, lossAfter: 0, base, tax: progressiveTax(base) }
    }
    const b = g.bucket
    const exempt = b === 'stock' && g.sales <= TAX_RULES.stockExemptSales
    let lossUsed = 0
    let base = 0
    if (g.result < 0) loss[b] = sumMoney([loss[b], -g.result])
    else if (!exempt) {
      // lucro isento não consome prejuízo; lucro tributável é abatido do prejuízo acumulado
      lossUsed = Math.min(loss[b], g.result)
      loss[b] = sumMoney([loss[b], -lossUsed])
      base = sumMoney([g.result, -lossUsed])
    }
    const pct = b === 'stock' ? TAX_RULES.stockPct : TAX_RULES.fiiPct
    return { ...g, exempt, lossUsed, lossAfter: loss[b], base, tax: roundMoney((base * pct) / 100) }
  })
}

/** Último dia útil (segunda a sexta) do mês seguinte. Feriados não entram: confira o calendário. */
export function darfDueDate(month: string): string {
  let d = lastDayOfMonth(addMonths(parseISO(`${month}-01`), 1))
  while (d.getDay() === 0 || d.getDay() === 6) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1)
  return format(d, 'yyyy-MM-dd')
}

export interface Darf {
  month: string
  code: '6015' | '4600'
  /** imposto apurado no mês */
  tax: number
  /** imposto de meses anteriores que ficou abaixo do mínimo e foi acumulado */
  carried: number
  total: number
  /** abaixo de R$ 10 o DARF não é pago: o valor passa para o mês seguinte */
  payable: boolean
  dueDate: string
}

/** DARFs a pagar, por mês e código (ações e FII somam no 6015). */
export function darfs(rows: MonthTax[]): Darf[] {
  const byKey = new Map<string, { month: string; code: '6015' | '4600'; tax: number }>()
  for (const r of rows) {
    if (r.tax <= 0) continue
    const code = DARF_CODE[r.bucket]
    const key = `${r.month}|${code}`
    const d = byKey.get(key) ?? { month: r.month, code, tax: 0 }
    d.tax = sumMoney([d.tax, r.tax])
    byKey.set(key, d)
  }
  const carry: Record<string, number> = { '6015': 0, '4600': 0 }
  return [...byKey.values()].sort((a, b) => a.month.localeCompare(b.month) || a.code.localeCompare(b.code)).map((d) => {
    const carried = carry[d.code]!
    const total = sumMoney([d.tax, carried])
    const payable = total >= TAX_RULES.minDarf
    carry[d.code] = payable ? 0 : total
    return { ...d, carried, total, payable, dueDate: darfDueDate(d.month) }
  })
}

const STABLECOINS = new Set(['USDT', 'USDC', 'DAI', 'BUSD', 'TUSD', 'USDP', 'FDUSD', 'PYUSD', 'BRZ', 'BRL1'])

/** Grupo e código da ficha "Bens e Direitos" (IRPF). Confira na declaração: há casos especiais (ETFs, BDRs, fundos). */
export function declarationCode(p: Pick<Position, 'assetClass' | 'ticker' | 'fixed'>): { group: string; code: string; label: string } {
  switch (p.assetClass) {
    case 'stock': return { group: '03', code: '01', label: 'Ações (inclusive as listadas em bolsa)' }
    case 'fii': return { group: '07', code: '03', label: 'Fundos Imobiliários (FII)' }
    case 'fixed-income': return p.fixed?.taxExempt
      ? { group: '04', code: '03', label: 'Títulos isentos (LCI, LCA, CRI, CRA…)' }
      : { group: '04', code: '02', label: 'Títulos sujeitos à tributação (Tesouro, CDB, RDB…)' }
    case 'crypto': return p.ticker === 'BTC'
      ? { group: '08', code: '01', label: 'Bitcoin' }
      : STABLECOINS.has(p.ticker) ? { group: '08', code: '03', label: 'Stablecoins' } : { group: '08', code: '02', label: 'Outras criptomoedas' }
    case 'foreign': return { group: '03', code: '01', label: 'Ações no exterior (ETFs e fundos têm outro código)' }
    case 'other': return { group: '99', code: '99', label: 'Outros bens e direitos' }
  }
}

export interface DeclarationRow {
  key: string
  ticker: string
  assetClass: AssetClass
  group: string
  code: string
  codeLabel: string
  /** situação (custo) em 31/12 do ano anterior e do ano */
  previous: number
  current: number
  quantity: number
  /** sugestão de texto para o campo "Discriminação" */
  description: string
}

function describe(p: Position): string {
  const cls = ASSET_CLASS_LABELS[p.assetClass].toLowerCase()
  const qty = formatQuantity(p.quantity)
  if (p.assetClass === 'foreign') {
    return `${qty} unidade(s) de ${p.ticker} (${cls}), preço médio de ${formatMoney(p.averagePrice, 'USD')}. Custo em reais pela cotação do dólar de cada compra: ${formatBRL(p.cost)}.`
  }
  if (p.assetClass === 'fixed-income') {
    const maturity = p.fixed?.maturityDate ? `, vencimento em ${brDate(p.fixed.maturityDate)}` : ''
    return `${p.ticker}: valor aplicado de ${formatBRL(p.cost)}${maturity}.`
  }
  return `${qty} unidade(s) de ${p.ticker} (${cls}), preço médio de ${formatBRL(p.averagePrice)}. Custo total de ${formatBRL(p.cost)}.`
}

/** Linhas de "Bens e Direitos" para o ano: custo em 31/12 do ano anterior e do ano (o IR usa o custo, não o valor de mercado). */
export function assetsDeclaration(ops: Investment[], year: number): DeclarationRow[] {
  const before = buildLedger(ops, `${year - 1}-12-31`)
  const after = buildLedger(ops, `${year}-12-31`)
  const prev = new Map(before.positions.map((p) => [p.key, p]))
  const rows: DeclarationRow[] = []
  const seen = new Set<string>()
  for (const p of after.positions) {
    seen.add(p.key)
    const c = declarationCode(p)
    rows.push({ key: p.key, ticker: p.ticker, assetClass: p.assetClass, group: c.group, code: c.code, codeLabel: c.label, previous: prev.get(p.key)?.cost ?? 0, current: p.cost, quantity: p.quantity, description: describe(p) })
  }
  // vendido durante o ano: continua na declaração com a situação atual zerada
  for (const p of before.positions) {
    if (seen.has(p.key)) continue
    const c = declarationCode(p)
    rows.push({ key: p.key, ticker: p.ticker, assetClass: p.assetClass, group: c.group, code: c.code, codeLabel: c.label, previous: p.cost, current: 0, quantity: 0, description: `${p.ticker}: vendido em ${year}.` })
  }
  return rows.sort((a, b) => a.group.localeCompare(b.group) || a.code.localeCompare(b.code) || a.ticker.localeCompare(b.ticker))
}

export interface IncomeLine {
  label: string
  amount: number
  withheld: number
}

/** Rendimentos do ano para as fichas "Isentos" e "Tributação exclusiva". */
export function incomeSummary(dividends: Dividend[], rows: MonthTax[], year: number) {
  const inYear = dividends.filter((d) => d.date.startsWith(`${year}-`))
  const sum = (kind: Dividend['kind']) => {
    const list = inYear.filter((d) => d.kind === kind)
    return { amount: sumMoney(list.map((d) => d.amount)), withheld: sumMoney(list.map((d) => d.withheld ?? 0)) }
  }
  const exemptGains = (bucket: TaxBucket) =>
    sumMoney(rows.filter((r) => r.bucket === bucket && r.exempt && r.result > 0 && r.month.startsWith(`${year}-`)).map((r) => r.result))

  const exempt: IncomeLine[] = [
    { label: 'Dividendos', ...sum('dividend') },
    { label: 'Rendimentos de FII', ...sum('income') },
    { label: `Lucro com ações em meses com vendas até ${formatBRL(TAX_RULES.stockExemptSales)}`, amount: exemptGains('stock'), withheld: 0 },
    { label: `Lucro com cripto em meses com vendas até ${formatBRL(TAX_RULES.cryptoExemptSales)}`, amount: exemptGains('crypto'), withheld: 0 },
  ]
  const exclusive: IncomeLine[] = [
    { label: 'Juros sobre capital próprio (JCP)', ...sum('jcp') },
    { label: 'Juros e cupons', ...sum('interest') },
  ]
  return { exempt: exempt.filter((l) => l.amount > 0), exclusive: exclusive.filter((l) => l.amount > 0), other: sum('other') }
}

/**
 * Meses em que uma mesma empresa pagou mais de R$ 50 mil em dividendos: a partir de 2026 há retenção de 10% na fonte
 * sobre o total do mês (Lei 15.270/2025). Serve de alerta para conferir o informe de rendimentos.
 */
export function largeDividendMonths(dividends: Dividend[]) {
  const map = new Map<string, { month: string; ticker: string; amount: number }>()
  for (const d of dividends) {
    if (d.kind !== 'dividend' || d.date < '2026-01-01') continue
    const month = d.date.slice(0, 7)
    const ticker = d.ticker.trim().toUpperCase()
    const key = `${month}|${ticker}`
    const g = map.get(key) ?? { month, ticker, amount: 0 }
    g.amount = sumMoney([g.amount, d.amount, d.withheld ?? 0]) // o limite vale para o valor bruto
    map.set(key, g)
  }
  return [...map.values()].filter((g) => g.amount > TAX_RULES.largeDividend).sort((a, b) => a.month.localeCompare(b.month))
}

/** Anos com alguma operação ou provento (o mais recente primeiro), para escolher o ano da declaração. */
export function taxYears(ops: Investment[], dividends: Dividend[], currentYear: number): number[] {
  const years = new Set<number>([currentYear])
  for (const op of ops) years.add(Number(op.purchaseDate.slice(0, 4)))
  for (const d of dividends) years.add(Number(d.date.slice(0, 4)))
  return [...years].filter((y) => Number.isFinite(y) && y <= currentYear).sort((a, b) => b - a)
}
