import { fetchJson } from '@/lib/http'

/** AwesomeAPI — cotações de moedas e cripto, sem chave. */
export interface Rate {
  code: string
  name: string
  bid: number
  changePct: number
}

type Raw = Record<string, { code: string; name: string; bid: string; pctChange: string }>

export async function fetchRates(pairs = ['USD-BRL', 'EUR-BRL', 'BTC-BRL']): Promise<Rate[]> {
  const raw = await fetchJson<Raw>(`https://economia.awesomeapi.com.br/json/last/${pairs.join(',')}`)
  return Object.values(raw).map((r) => ({
    code: r.code,
    name: r.name.split('/')[0],
    bid: Number(r.bid),
    changePct: Number(r.pctChange),
  }))
}
