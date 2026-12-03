import { fetchJson } from '@/lib/http'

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
