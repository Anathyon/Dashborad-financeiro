import { formatPct } from '@/lib/format'

/** Formatação dos dados de mercado. Frações (0,123) para porcentagem; "—" para o que não existe. */

const bigBrl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 2 })
const multiple = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const integer = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const perShareFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 })

/** "R$ 1,23 bi", "R$ 560 mi": valores de empresa, que em reais cheios não cabem na tela. */
export const formatBigBRL = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '—' : bigBrl.format(v))
/** Fração (0,123) em porcentagem ("12,30%"). */
export const formatFraction = (v: number | undefined, digits = 2) => (v === undefined || !Number.isFinite(v) ? '—' : formatPct(v * 100, digits))
/** Múltiplos (P/L, P/VP): "8,45". */
export const formatMultiple = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '—' : multiple.format(v))
export const formatInteger = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '—' : integer.format(v))
/** Proventos por ação têm muitas casas (R$ 0,2317243): mostra até 4, sem zeros à toa. */
export const formatPerShare = (v: number) => perShareFmt.format(v)

export const dividendTypeLabel = (type: string) => (type === 'JCP' ? 'JCP' : type.charAt(0) + type.slice(1).toLowerCase())

/** "17/12/2026 às 14:05" (no fuso de quem está vendo). */
export function formatQuoteTime(time: string | undefined): string | undefined {
  if (!time) return undefined
  const d = new Date(time)
  if (Number.isNaN(d.getTime())) return undefined
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
}

/** Tipo pelo final do código da B3 (3 = ON, 4 = PN, 11 = unit/ETF/FII, 34 = BDR...). */
export function assetTypeLabel(symbol: string, kind?: 'stock' | 'fii'): string {
  if (kind === 'fii') return 'Fundo imobiliário'
  switch (symbol.match(/\d+$/)?.[0]) {
    case '3': return 'Ação ordinária (ON)'
    case '4': return 'Ação preferencial (PN)'
    case '5': return 'Ação preferencial classe A'
    case '6': return 'Ação preferencial classe B'
    case '11': return 'Unit ou ETF'
    case '31': case '32': case '33': case '34': case '35': case '39': return 'BDR'
    default: return 'Ativo da B3'
  }
}

/** "11728688000147" → "11.728.688/0001-47" (outro formato aparece como veio). */
export function formatCnpj(v: string | undefined): string {
  if (!v) return '—'
  const d = v.replace(/\D/g, '')
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : v
}

/** Primeira letra maiúscula ("tijolo" → "Tijolo"); vazio vira "—". */
export const capitalize = (v: string | undefined) => (v ? v.charAt(0).toLocaleUpperCase('pt-BR') + v.slice(1) : '—')

export const assetPath = (ticker: string) => `/ativos/${encodeURIComponent(ticker.trim().toUpperCase())}`
