/**
 * Cores e tinta dos gráficos, como variáveis CSS (definidas em index.css para o tema claro e o escuro).
 * Conferidas com o validador de paleta do skill de dataviz (CVD + contraste):
 *  - claro (superfície branca): entradas × saídas verde da marca + vermelho, ΔE 9,6 para deuteranopia (meta ≥ 8);
 *  - escuro (superfície #111a2e): #34d399 + #ef4444, ΔE 13,8 para deuteranopia, contraste 9,0:1 e 4,6:1;
 *  - série única neutra: azul (#257de0 no claro, #60a5fa no escuro).
 * Verde/vermelho carregam o sentido (entrada/saída), e nunca a única pista: sempre há legenda,
 * valores em texto e tabela equivalente.
 */
export const CHART = {
  income: 'var(--chart-income)',
  expense: 'var(--chart-expense)',
  accent: 'var(--chart-accent)',
  /** série de contexto (ex.: "total investido" ao lado dos juros) */
  muted: 'var(--chart-muted)',
  ink: 'var(--chart-ink)',
  grid: 'var(--chart-grid)',
  axis: 'var(--chart-axis)',
  /** faixa que destaca a coluna sob o mouse */
  cursor: 'var(--chart-cursor)',
  /** contorno dos pontos de linha, na cor da superfície */
  surface: 'var(--color-surface)',
} as const
