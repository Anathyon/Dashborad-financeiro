import { addDays, addMonths, format, isWeekend, subYears } from 'date-fns'
import type { Page } from '@playwright/test'
import { json } from './helpers'

/**
 * Respostas fictícias do proxy de cotações (/api/quote) para os testes do Mercado: números inventados, no formato que
 * api/quote.ts devolve. Nenhum teste fala com a brapi (a cota do plano é mensal).
 */
const iso = (d: Date) => format(d, 'yyyy-MM-dd')

/** Pregões do último ano, subindo de 30 para 38. */
function dailyPoints(today = new Date()) {
  const points: { date: string; close: number; adjClose: number; volume: number }[] = []
  const start = subYears(today, 1)
  const days: Date[] = []
  for (let d = start; d <= today; d = addDays(d, 1)) if (!isWeekend(d)) days.push(d)
  days.forEach((d, i) => {
    const close = Math.round((30 + (8 * i) / (days.length - 1)) * 100) / 100
    points.push({ date: iso(d), close, adjClose: close, volume: 40_000_000 })
  })
  return points
}

/** Fechamentos mensais dos últimos 10 anos, de 12 para 38. */
function monthlyPoints(today = new Date()) {
  const first = addMonths(new Date(today.getFullYear(), today.getMonth(), 1), -119)
  return Array.from({ length: 120 }, (_, i) => {
    const close = Math.round((12 + (26 * i) / 119) * 100) / 100
    return { date: iso(addMonths(first, i)), close, adjClose: close, volume: 900_000_000 }
  })
}

export function stockAsset(today = new Date()) {
  const daily = dailyPoints(today)
  const last = daily.at(-1)!
  return {
    symbol: 'PETR4',
    name: 'Petróleo Brasileiro S.A. Petrobras',
    shortName: 'PETROBRAS PN',
    kind: 'stock',
    currency: 'BRL',
    profile: { sector: 'Petróleo, Gás e Biocombustíveis', industry: 'Exploração e refino', city: 'Rio de Janeiro', state: 'RJ', summary: 'Empresa de energia (texto de teste).', employees: 40_000 },
    stats: { marketCap: 480e9, enterpriseValue: 700e9, sharesOutstanding: 13e9, bookValuePerShare: 30, trailingPE: 5, eps: 7.6, evToEbitda: 3.2, beta: 1.1, yearChange: 0.26 },
    financial: { revenue: 490e9, ebitda: 230e9, grossMargin: 0.5, ebitdaMargin: 0.47, profitMargin: 0.2, roe: 0.25, roa: 0.09, currentRatio: 0.9, debtToEquity: 0.8, netDebtToEbitda: 1.1, revenueGrowth: 0.05, earningsGrowth: -0.1 },
    income: [
      { year: today.getFullYear() - 3, revenue: 510e9, netIncome: 125e9 },
      { year: today.getFullYear() - 2, revenue: 490e9, netIncome: 36e9 },
      { year: today.getFullYear() - 1, revenue: 480e9, netIncome: 90e9 },
    ],
    balance: { date: `${today.getFullYear() - 1}-12-31`, totalAssets: 1.1e12, equity: 400e9, cash: 70e9 },
    dividends: [
      { type: 'DIVIDENDO', rate: 1.2, comDate: iso(addMonths(today, -10)), paymentDate: iso(addMonths(today, -9)) },
      { type: 'JCP', rate: 0.9, comDate: iso(addMonths(today, -5)), paymentDate: iso(addMonths(today, -4)) },
      { type: 'DIVIDENDO', rate: 0.8, comDate: iso(addDays(today, -10)), paymentDate: iso(addMonths(today, 1)) },
    ],
    quote: { symbol: 'PETR4', name: 'Petrobras PN', price: last.close, changePct: 0.5 },
    monthly: monthlyPoints(today),
  }
}

const LIST = [
  { symbol: 'PETR4', name: 'Petrobras PN', price: 38, changePct: 1.2, volume: 50_000_000, marketCap: 480e9, sector: 'Energy Minerals', type: 'stock' },
  { symbol: 'VALE3', name: 'Vale ON', price: 60, changePct: -0.8, volume: 30_000_000, marketCap: 270e9, sector: 'Non-Energy Minerals', type: 'stock' },
]

/** Responde cada modo do proxy; `calls` registra o que a tela pediu. */
export async function mockMarket(page: Page) {
  const calls: string[] = []
  await page.route('**/api/quote*', (route) => {
    const params = new URL(route.request().url()).searchParams
    calls.push(params.toString())
    if (params.get('list') === 'browse') return json(route, { items: LIST, page: 1, totalPages: 1 })
    if (params.get('list') === 'search') {
      const q = (params.get('q') ?? '').toUpperCase()
      return json(route, { items: LIST.filter((i) => i.symbol.includes(q) || i.name.toUpperCase().includes(q)) })
    }
    if (params.get('asset') === 'PETR4') return json(route, stockAsset())
    if (params.get('history') === 'PETR4') return json(route, { symbol: 'PETR4', range: params.get('range'), interval: '1d', points: dailyPoints() })
    if (params.get('ticker')) {
      const item = LIST.find((i) => i.symbol === params.get('ticker'))
      return item ? json(route, { symbol: item.symbol, name: item.name, price: item.price, changePct: item.changePct }) : json(route, { error: 'not_found' }, 404)
    }
    return json(route, { error: 'not_found' }, 404)
  })
  return calls
}
