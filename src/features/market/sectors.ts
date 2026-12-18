/**
 * Setores em português. A listagem de ativos vem com a classificação em inglês ("Finance", "Energy Minerals"); o
 * perfil da empresa normalmente já vem em português, mas às vezes chega na versão em inglês ("Financial Services").
 * Um nome desconhecido (ou já em português) aparece como veio, para nunca sumir da tela.
 */
const SECTORS: Record<string, string> = {
  // listagem
  'Commercial Services': 'Serviços comerciais',
  Communications: 'Comunicações',
  'Consumer Durables': 'Bens de consumo duráveis',
  'Consumer Non-Durables': 'Bens de consumo não duráveis',
  'Consumer Services': 'Serviços ao consumidor',
  'Distribution Services': 'Distribuição',
  'Electronic Technology': 'Tecnologia eletrônica',
  'Energy Minerals': 'Petróleo, gás e carvão',
  Finance: 'Financeiro',
  Government: 'Governo',
  'Health Services': 'Serviços de saúde',
  'Health Technology': 'Tecnologia em saúde',
  'Industrial Services': 'Serviços industriais',
  Miscellaneous: 'Diversos',
  'Non-Energy Minerals': 'Mineração e siderurgia',
  'Process Industries': 'Indústria de transformação',
  'Producer Manufacturing': 'Bens industriais',
  'Retail Trade': 'Varejo',
  'Technology Services': 'Serviços de tecnologia',
  Transportation: 'Transporte',
  Utilities: 'Utilidade pública',
  // perfil da empresa
  'Basic Materials': 'Materiais básicos',
  'Communication Services': 'Comunicações',
  'Consumer Cyclical': 'Consumo cíclico',
  'Consumer Defensive': 'Consumo não cíclico',
  Energy: 'Petróleo, gás e energia',
  'Financial Services': 'Financeiro',
  Healthcare: 'Saúde',
  Industrials: 'Bens industriais',
  'Real Estate': 'Imobiliário',
  Technology: 'Tecnologia',
}

export const sectorLabel = (sector: string | undefined): string | undefined => (sector ? SECTORS[sector] ?? sector : undefined)
