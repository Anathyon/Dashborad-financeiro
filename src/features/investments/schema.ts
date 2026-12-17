import { z } from 'zod'
import type { AssetClass, DividendKind, Indexer, OperationKind } from '@/db'
import { MAX_AMOUNT } from '@/features/transactions/schema'
import { hasAtMostCents } from '@/lib/money'

// O formulário nunca pode aceitar mais do que `validInvestment` (firestore.rules) permite; pode aceitar
// menos (ex.: formato do código por tipo de ativo). rules-tests/ confere esse sentido de compatibilidade.
/** nome livre da renda fixa e de "outros" (ex.: "CDB Banco X 110% CDI 2028"); os códigos de bolsa são bem menores */
export const MAX_TICKER = 40
/** a regra exige quantidade e preço < 1e12 */
export const MAX_VALUE = 999_999_999_999
/** a regra exige cotação do dólar < 1000 */
export const MAX_FX = 999.9999

// Mesmos formatos que o proxy de cotações (/api/quote) e fetchCryptoQuote aceitam: um código fora
// disso nunca teria cotação, então é melhor avisar no cadastro do que mostrar "indisponível" depois.
const B3_CODE = /^[A-Z0-9]{4,10}$/
const CRYPTO_SYMBOL = /^[A-Z0-9]{2,10}$/
/** bolsas americanas: VOO, AAPL, BRK.B */
const FOREIGN_CODE = /^[A-Z0-9.-]{1,12}$/

export const ASSET_CLASSES = ['stock', 'fii', 'fixed-income', 'crypto', 'foreign', 'other'] as const satisfies readonly AssetClass[]
export const OPERATION_KINDS = ['buy', 'sell'] as const satisfies readonly OperationKind[]
export const INDEXERS = ['pre', 'cdi', 'ipca', 'selic'] as const satisfies readonly Indexer[]
export const DIVIDEND_KINDS = ['dividend', 'jcp', 'income', 'interest', 'other'] as const satisfies readonly DividendKind[]

/** Faixa aceita da taxa de cada indexador (as regras aceitam de −100 a 1000; aqui só o que faz sentido). */
export const RATE_LIMITS: Record<Indexer, { min: number; max: number; unit: string }> = {
  pre: { min: 0, max: 100, unit: '% ao ano' },
  cdi: { min: 1, max: 300, unit: '% do CDI' },
  selic: { min: 1, max: 300, unit: '% da Selic' },
  ipca: { min: -10, max: 30, unit: '% ao ano + IPCA' },
}

/** Mensagem de erro quando o código não combina com a classe; undefined quando está tudo certo. */
export function tickerProblem(assetClass: AssetClass, ticker: string): string | undefined {
  const code = ticker.trim().toUpperCase()
  if ((assetClass === 'stock' || assetClass === 'fii') && !B3_CODE.test(code)) return 'Use o código da B3, como PETR4 ou HGLG11'
  if (assetClass === 'crypto' && !CRYPTO_SYMBOL.test(code)) return 'Use o símbolo da moeda, como BTC ou ETH'
  if (assetClass === 'foreign' && !FOREIGN_CODE.test(code)) return 'Use o código da bolsa americana, como VOO ou AAPL'
  return undefined
}

const ticker = z.string().trim().min(2, 'Informe o ativo').max(MAX_TICKER, `Use no máximo ${MAX_TICKER} caracteres`)

export const investmentSchema = z.object({
  kind: z.enum(OPERATION_KINDS),
  ticker,
  assetClass: z.enum(ASSET_CLASSES),
  quantity: z.number({ error: 'Informe a quantidade' }).positive('A quantidade deve ser maior que zero').max(MAX_VALUE, 'Valor alto demais'),
  averagePrice: z.number({ error: 'Informe o preço' }).positive('O preço deve ser maior que zero').max(MAX_VALUE, 'Valor alto demais'),
  purchaseDate: z.iso.date('Informe uma data válida'),
  fees: z.number({ error: 'Informe um número' }).min(0, 'Não pode ser negativo').max(MAX_VALUE, 'Valor alto demais').optional(),
  fxRate: z.number({ error: 'Informe a cotação do dólar' }).positive('A cotação deve ser maior que zero').max(MAX_FX, 'Cotação alta demais').optional(),
  indexer: z.enum(INDEXERS).optional(),
  rate: z.number({ error: 'Informe a taxa' }).optional(),
  maturityDate: z.iso.date('Informe uma data válida').optional(),
  taxExempt: z.boolean().optional(),
}).superRefine((v, ctx) => {
  const problem = tickerProblem(v.assetClass, v.ticker)
  if (problem) ctx.addIssue({ code: 'custom', path: ['ticker'], message: problem })
  if (v.assetClass === 'foreign' && v.fxRate === undefined) ctx.addIssue({ code: 'custom', path: ['fxRate'], message: 'Informe a cotação do dólar na data' })
  if (v.assetClass === 'fixed-income' && v.kind === 'buy' && v.indexer) {
    const lim = RATE_LIMITS[v.indexer]
    if (v.rate === undefined) ctx.addIssue({ code: 'custom', path: ['rate'], message: 'Informe a taxa' })
    else if (!Number.isFinite(v.rate) || v.rate < lim.min || v.rate > lim.max) ctx.addIssue({ code: 'custom', path: ['rate'], message: `Use de ${lim.min} a ${lim.max} (${lim.unit})` })
    if (v.maturityDate && typeof v.purchaseDate === 'string' && v.maturityDate <= v.purchaseDate) ctx.addIssue({ code: 'custom', path: ['maturityDate'], message: 'O vencimento deve ser depois da aplicação' })
  }
}, {
  // Sem isto, o erro do código só apareceria depois de corrigir os outros campos (o zod pula
  // refinamentos quando há erros de tipo, como a quantidade vazia).
  when: ({ value }) => {
    const v = value as { ticker?: unknown; assetClass?: unknown }
    return typeof v?.ticker === 'string' && v.ticker.trim().length >= 2 && ASSET_CLASSES.includes(v.assetClass as AssetClass)
  },
})

export type InvestmentForm = z.infer<typeof investmentSchema>

/**
 * O que vai para o banco: só os campos que valem para a classe e o tipo de operação (trocar a classe no formulário
 * não deixa um indexador esquecido numa ação, nem um dólar numa compra em reais).
 */
export function toInvestmentData(v: InvestmentForm) {
  const fixed = v.assetClass === 'fixed-income' && v.kind === 'buy' && v.indexer !== undefined
  return {
    kind: v.kind,
    ticker: v.ticker.trim().toUpperCase(),
    assetClass: v.assetClass,
    quantity: v.quantity,
    averagePrice: v.averagePrice,
    purchaseDate: v.purchaseDate,
    fees: v.fees ? v.fees : undefined,
    fxRate: v.assetClass === 'foreign' ? v.fxRate : undefined,
    indexer: fixed ? v.indexer : undefined,
    rate: fixed ? v.rate : undefined,
    maturityDate: fixed ? v.maturityDate : undefined,
    taxExempt: fixed && v.taxExempt ? true : undefined,
  }
}

export const dividendSchema = z.object({
  ticker,
  kind: z.enum(DIVIDEND_KINDS),
  amount: z.number({ error: 'Informe o valor' }).positive('O valor deve ser maior que zero').max(MAX_AMOUNT, 'Valor alto demais').refine(hasAtMostCents, 'Use no máximo 2 casas decimais'),
  date: z.iso.date('Informe uma data válida'),
  withheld: z.number({ error: 'Informe um número' }).min(0, 'Não pode ser negativo').max(MAX_AMOUNT, 'Valor alto demais').refine(hasAtMostCents, 'Use no máximo 2 casas decimais').optional(),
})
export type DividendForm = z.infer<typeof dividendSchema>

export const manualPriceSchema = z.object({
  price: z.number({ error: 'Informe o preço' }).positive('O preço deve ser maior que zero').max(MAX_VALUE, 'Valor alto demais'),
})
export type ManualPriceForm = z.infer<typeof manualPriceSchema>
