import { format, lastDayOfMonth, parseISO } from 'date-fns'
import { getAppCheckToken } from '@/lib/appCheck'
import { getIdToken } from '@/lib/authToken'
import { fetchJson, HttpError } from '@/lib/http'

/**
 * Cotações B3 via nosso proxy (/api/quote). O token da brapi fica só no servidor;
 * o navegador autentica com o ID token do Firebase.
 */
export interface Quote {
  symbol: string
  name: string
  price: number
  changePct: number
  /** dados do dia e de 52 semanas: podem faltar (ativo sem negócios, provedor sem o dado) */
  change?: number
  previousClose?: number
  open?: number
  dayHigh?: number
  dayLow?: number
  volume?: number
  marketCap?: number
  yearLow?: number
  yearHigh?: number
  /** ícone do ativo (só do domínio da brapi, conferido no proxy) */
  logo?: string
  /** hora da cotação (ISO) */
  time?: string
}

/**
 * Endereço do proxy: o próprio site (Vercel) ou, quando o app é servido por outro endereço (Firebase Hosting), o
 * definido em VITE_QUOTE_API_URL (só https, sem caminho). Fora desse formato, vale o próprio site.
 */
export function quoteApiBase(raw: unknown): string {
  const url = String(raw ?? '').trim().replace(/\/+$/, '')
  return /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(url) ? url : ''
}
const QUOTE_API = `${quoteApiBase(import.meta.env.VITE_QUOTE_API_URL)}/api/quote`
/** Endereço completo de um pedido ao proxy (`query` sem o "?"). */
export const quoteUrl = (query: string) => `${QUOTE_API}?${query}`

/** Cabeçalhos do proxy: o ID token do Firebase e, quando o App Check está ligado, o token dele. */
export async function proxyHeaders(): Promise<Record<string, string>> {
  const [idToken, appCheckToken] = await Promise.all([getIdToken(), getAppCheckToken()])
  if (!idToken) throw new HttpError('http', 'Não autenticado', 401)
  return appCheckToken ? { Authorization: `Bearer ${idToken}`, 'X-Firebase-AppCheck': appCheckToken } : { Authorization: `Bearer ${idToken}` }
}

export async function fetchQuote(ticker: string): Promise<Quote> {
  const headers = await proxyHeaders()
  try {
    return await fetchJson<Quote>(quoteUrl(`ticker=${encodeURIComponent(ticker.trim().toUpperCase())}`), { headers })
  } catch (e) {
    // o proxy responde 400 quando o código não tem formato de ticker da B3
    if (e instanceof HttpError && e.kind === 'http' && e.status === 400) throw new HttpError('symbol', 'Código de ativo inválido', 400)
    throw e
  }
}

export type HistoryRange = '3mo' | '6mo' | '1y' | '2y' | '5y' | '10y' | 'max'

/** O menor período da brapi que cobre desde `from` até hoje (quanto menor, maior a chance de caber no plano). */
export function historyRange(from: string, today: string): HistoryRange {
  const months = (Number(today.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(from.slice(5, 7)) + 1
  return months <= 3 ? '3mo' : months <= 6 ? '6mo' : months <= 12 ? '1y' : months <= 24 ? '2y' : months <= 60 ? '5y' : months <= 120 ? '10y' : 'max'
}

/**
 * Fechamentos mensais de um índice via proxy (/api/quote?index=). Cada ponto vem com a data de início do mês;
 * o fechamento é o do fim do mês, então a data vira o dia anterior ao ponto seguinte (o último fica com hoje).
 * Erro 403 = o plano da brapi não cobre o período (o gratuito tem só 3 meses).
 */
export async function fetchIndexHistory(index: 'IBOV', range: HistoryRange, today: string): Promise<{ date: string; close: number }[]> {
  const headers = await proxyHeaders()
  const body = await fetchJson<{ points?: { date: string; close: number }[] }>(quoteUrl(`index=${index}&range=${range}`), { headers })
  return closingDates(body.points ?? [], today)
}

/** Data de cada fechamento: véspera do ponto seguinte; o último é o preço de hoje. */
export function closingDates(points: { date: string; close: number }[], today: string) {
  const sorted = points.filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(p.close) && p.close > 0).sort((a, b) => a.date.localeCompare(b.date))
  return sorted.map((p, i) => {
    const next = sorted[i + 1]
    // o último ponto é o mês corrente (fechamento = hoje) ou um mês já encerrado (fechamento = último dia dele)
    if (!next) return { date: p.date.slice(0, 7) === today.slice(0, 7) ? today : format(lastDayOfMonth(parseISO(p.date)), 'yyyy-MM-dd'), close: p.close }
    const d = new Date(`${next.date}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() - 1)
    return { date: d.toISOString().slice(0, 10), close: p.close }
  })
}
