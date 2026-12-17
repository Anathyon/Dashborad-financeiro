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
    // A CoinMarketCap identifica moedas pelo nome ("bitcoin"), não pelo símbolo ("btc"): um link
    // direto com o símbolo daria 404. A busca leva o usuário à página certa.
    return [
      { label: 'CoinMarketCap', description: 'Preço, mercado e notícias da moeda', url: `https://www.google.com/search?q=${enc(`${t.toUpperCase()} site:coinmarketcap.com`)}` },
      { label: 'Cotação e notícias', description: 'Busca por preço e novidades da criptomoeda', url: `https://www.google.com/search?q=${enc(`${t.toUpperCase()} criptomoeda cotação`)}` },
    ]
  }

  if (assetClass === 'foreign') {
    return [
      { label: 'Yahoo Finance', description: 'Cotação em dólar, histórico e resultados', url: `https://finance.yahoo.com/quote/${enc(t.toUpperCase())}/` },
      { label: 'SEC EDGAR', description: 'Documentos oficiais entregues à SEC (EUA)', url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${enc(t.toUpperCase())}` },
    ]
  }

  return [{ label: 'Buscar no Google', description: 'Pesquisar informações do ativo', url: `https://www.google.com/search?q=${enc(t)}` }]
}
