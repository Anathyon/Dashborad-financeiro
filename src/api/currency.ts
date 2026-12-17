import { fetchJson, HttpError } from '@/lib/http'
import type { Quote } from './brapi'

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
    name: r.name.split('/')[0] ?? r.name,
    bid: Number(r.bid),
    changePct: Number(r.pctChange),
  }))
}

const CRYPTO_SYMBOL = /^[A-Z0-9]{2,10}$/

/** Cotação de uma criptomoeda em reais (ex.: BTC, ETH). Símbolo desconhecido vira 404. */
export async function fetchCryptoQuote(symbol: string): Promise<Quote> {
  const code = symbol.trim().toUpperCase()
  // o símbolo vai direto para a URL: só aceitamos o formato de um código de moeda
  if (!CRYPTO_SYMBOL.test(code)) throw new HttpError('http', 'Símbolo inválido', 404)
  const [rate] = await fetchRates([`${code}-BRL`])
  if (!rate || !Number.isFinite(rate.bid)) throw new HttpError('http', 'Cotação indisponível', 404)
  return { symbol: code, name: rate.name, price: rate.bid, changePct: Number.isFinite(rate.changePct) ? rate.changePct : 0 }
}
