import { reportLinksFor } from './links'

describe('reportLinksFor', () => {
  it('gera links de ações com ticker em minúsculas', () => {
    const links = reportLinksFor('PETR4', 'stock')
    expect(links.some((l) => l.url === 'https://statusinvest.com.br/acoes/petr4')).toBe(true)
  })
  it('usa a rota de FIIs para fundos imobiliários', () => {
    expect(reportLinksFor('HGLG11', 'fii')[0]!.url).toContain('/funds/hglg11')
  })
  it('retorna vazio para ticker em branco', () => {
    expect(reportLinksFor('  ', 'stock')).toEqual([])
  })
  it('escapa caracteres especiais', () => {
    expect(reportLinksFor('a b', 'other')[0]!.url).toContain('a%20b')
    expect(reportLinksFor('a&b', 'crypto')[0]!.url).not.toContain('a&b')
  })
  // Regressão: o link direto /currencies/btc/ da CoinMarketCap dá 404 (o endereço usa o nome da moeda).
  it('cripto não monta endereço direto da CoinMarketCap com o símbolo', () => {
    for (const l of reportLinksFor('BTC', 'crypto')) expect(l.url).not.toContain('coinmarketcap.com/currencies')
  })
  it('exterior: Yahoo Finance e SEC com o código em maiúsculas e codificado', () => {
    const links = reportLinksFor('brk.b', 'foreign')
    expect(links.map((l) => l.url)).toEqual([
      'https://finance.yahoo.com/quote/BRK.B/',
      'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=BRK.B',
    ])
  })
})
