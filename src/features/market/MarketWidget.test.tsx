import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MarketWidget } from './MarketWidget'

const wrap = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MarketWidget />
  </QueryClientProvider>,
)
afterEach(() => vi.unstubAllGlobals())

describe('<MarketWidget />', () => {
  it('mostra dados quando as APIs respondem', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true, status: 200,
      json: async () => url.includes('awesomeapi')
        ? { USDBRL: { code: 'USD', name: 'Dólar/Real', bid: '5.64', pctChange: '1' } }
        : [{ data: '02/12/2026', valor: '13.65' }],
    })))
    wrap()
    expect(await screen.findByText('Dólar')).toBeInTheDocument()
    expect((await screen.findAllByText(/13,65% a\.a\./)).length).toBeGreaterThan(0)
  })

  it('exibe fallback amigável quando as APIs falham', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    wrap()
    const alerts = await screen.findAllByRole('alert')
    expect(alerts.length).toBe(2)
    expect(alerts[0]).toHaveTextContent(/tentar novamente/i)
  })
})
