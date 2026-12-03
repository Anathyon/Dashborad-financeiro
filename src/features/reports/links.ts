import type { AssetClass } from '@/db'

export interface ReportLink {
  label: string
  description: string
  url: string
}

const enc = encodeURIComponent

/**
 * Gera links externos (sem scraping, sem custo) para acompanhar relatórios gerenciais,
 * resultados trimestrais e documentos oficiais de cada ativo.
 */
export function reportLinksFor(ticker: string, assetClass: AssetClass): ReportLink[] {
  const t = ticker.trim().toLowerCase()
  if (!t) return []

  if (assetClass === 'fii') {
    return [
      { label: 'Funds Explorer', description: 'Indicadores, dividendos e relatórios gerenciais', url: `https://www.fundsexplorer.com.br/funds/${enc(t)}` },
      { label: 'Status Invest', description: 'Histórico e comparação com outros FIIs', url: `https://statusinvest.com.br/fundos-imobiliarios/${enc(t)}` },
      { label: 'Relatório gerencial', description: 'Busca do último relatório gerencial do fundo', url: `https://www.google.com/search?q=${enc(`${t.toUpperCase()} relatório gerencial`)}` },
    ]
  }

  if (assetClass === 'stock') {
    return [
      { label: 'Status Invest', description: 'Indicadores, resultados e dividendos', url: `https://statusinvest.com.br/acoes/${enc(t)}` },
      { label: 'Investidor10', description: 'Resumo, balanços e notícias', url: `https://investidor10.com.br/acoes/${enc(t)}/` },
      { label: 'Relações com Investidores', description: 'Busca pela página de RI oficial da empresa', url: `https://www.google.com/search?q=${enc(`${t.toUpperCase()} relações com investidores resultados trimestrais`)}` },
      { label: 'B3', description: 'Dados oficiais do emissor na B3', url: `https://www.b3.com.br/pt_br/market-data-e-indices/servicos-de-dados/market-data/consultas/mercado-a-vista/empresas-listadas/` },
    ]
  }

  if (assetClass === 'crypto') {
    return [{ label: 'CoinMarketCap', description: 'Preço, mercado e notícias', url: `https://coinmarketcap.com/currencies/${enc(t)}/` }]
  }

  return [{ label: 'Buscar no Google', description: 'Pesquisar informações do ativo', url: `https://www.google.com/search?q=${enc(t)}` }]
}
