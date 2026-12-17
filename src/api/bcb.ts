import { addDaysIso, addYearsIso } from '@/lib/dates'
import { fetchJson, HttpError } from '@/lib/http'

/** Séries do SGS (Banco Central do Brasil) — API pública, sem chave. */
export const SGS = { selic: 432, cdi: 4389, ipca: 433 } as const

interface SgsPoint { data: string; valor: string }

export interface Indicator {
  value: number
  /** dd/MM/yyyy */
  date: string
}

export async function fetchSgsLatest(series: number): Promise<Indicator> {
  const data = await fetchJson<SgsPoint[]>(
    `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${series}/dados/ultimos/1?formato=json`,
  )
  const last = data.at(-1)
  if (!last) throw new Error('Série vazia')
  return { value: Number(last.valor), date: last.data }
}

/** Séries usadas na correção da renda fixa e na comparação da carteira: taxas diárias (% a.d.) e IPCA mensal (% a.m.). */
export const SGS_HISTORY = { cdi: 12, selic: 11, ipca: 433 } as const
export type HistorySeries = keyof typeof SGS_HISTORY

export interface SeriesPoint {
  /** ISO yyyy-MM-dd */
  date: string
  value: number
}

const toBr = (iso: string) => iso.split('-').reverse().join('/')
const fromBr = (br: string) => br.split('/').reverse().join('-')
/** As séries diárias aceitam no máximo 10 anos por consulta: intervalos maiores viram várias consultas. */
const MAX_YEARS = 9

/** Valores de uma série do SGS entre duas datas ISO (inclusive), em ordem crescente e sem repetições. */
export async function fetchSgsRange(series: number, from: string, to: string): Promise<SeriesPoint[]> {
  if (from > to) return []
  const chunks: [string, string][] = []
  for (let start = from; ;) {
    const limit = addYearsIso(start, MAX_YEARS)
    const end = limit < to ? limit : to
    chunks.push([start, end])
    if (end === to) break
    start = addDaysIso(end, 1)
  }
  const parts = await Promise.all(chunks.map(([a, b]) =>
    fetchJson<SgsPoint[]>(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${series}/dados?formato=json&dataInicial=${toBr(a)}&dataFinal=${toBr(b)}`, { timeoutMs: 20_000 })
      // o SGS responde 404 quando o intervalo não tem nenhum dado (ex.: só um fim de semana)
      .catch((e: unknown) => (e instanceof HttpError && e.status === 404 ? [] : Promise.reject(e)))))
  const byDate = new Map<string, number>()
  for (const p of parts.flat()) {
    const value = Number(p.valor)
    if (typeof p.data === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(p.data) && Number.isFinite(value)) byDate.set(fromBr(p.data), value)
  }
  return [...byDate.entries()].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date))
}

