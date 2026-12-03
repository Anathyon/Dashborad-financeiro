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
}

export async function fetchQuote(ticker: string): Promise<Quote> {
  const idToken = await getIdToken()
  if (!idToken) throw new HttpError('http', 'Não autenticado', 401)
  return fetchJson<Quote>(`/api/quote?ticker=${encodeURIComponent(ticker.trim().toUpperCase())}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  })
}
