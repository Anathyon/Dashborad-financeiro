import { CHART } from '@/lib/chartTheme'

/** Texto do eixo: cor de tinta secundária, nunca a cor da série. */
export const axisTick = { fill: CHART.ink, fontSize: 12 } as const

export const axisLine = { stroke: CHART.axis } as const

/** Caixa do tooltip nas cores do tema (o padrão do Recharts é fundo branco fixo). */
export const tooltipStyle = {
  borderRadius: 8,
  border: '1px solid var(--chart-tooltip-border)',
  backgroundColor: CHART.surface,
  color: 'var(--color-slate-900)',
  boxShadow: 'none',
  fontSize: 13,
} as const

/** Legenda: o quadrinho leva a cor da série; o texto fica na cor de texto (a cor sozinha não é texto legível). */
export const legendText = (name: string) => <span style={{ color: CHART.ink }}>{name}</span>
