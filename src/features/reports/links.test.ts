import { reportLinksFor } from './links'

describe('reportLinksFor', () => {
  it('gera links de ações com ticker em minúsculas', () => {
    const links = reportLinksFor('PETR4', 'stock')
    expect(links.some((l) => l.url === 'https://statusinvest.com.br/acoes/petr4')).toBe(true)
  })
  it('usa a rota de FIIs para fundos imobiliários', () => {
    expect(reportLinksFor('HGLG11', 'fii')[0].url).toContain('/funds/hglg11')
  })
  it('retorna vazio para ticker em branco', () => {
    expect(reportLinksFor('  ', 'stock')).toEqual([])
  })
  it('escapa caracteres especiais', () => {
    expect(reportLinksFor('a b', 'crypto')[0].url).toContain('a%20b')
  })
})
