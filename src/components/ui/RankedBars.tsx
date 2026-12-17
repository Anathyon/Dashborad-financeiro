import { CHART } from '@/lib/chartTheme'

export interface RankedRow {
  key: string
  label: string
  value: number
  /** texto secundário ao lado do nome (ex.: a participação em %) */
  note?: string
}

/**
 * Barras horizontais ranqueadas, uma por parte, maior primeiro e numa só cor: é a forma certa para
 * comparar partes de um todo (donut e fatias coloridas não permitem comparar valores próximos, e
 * passam de ~6 cores sem ficar distinguíveis). Todos os valores aparecem em texto, então a lista
 * já é a sua própria tabela equivalente — nada depende de cor, hover ou tooltip.
 */
export function RankedBars({ rows, format, color = CHART.accent }: { rows: RankedRow[]; format: (v: number) => string; color?: string }) {
  const max = Math.max(0, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">
              {r.label}
              {r.note && <span className="ml-2 text-xs text-slate-500">{r.note}</span>}
            </span>
            <span className="shrink-0 font-medium tabular-nums">{format(r.value)}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-slate-100" aria-hidden>
            {/* ponta de dados arredondada, base reta; largura mínima para valores pequenos não sumirem */}
            <div
              className="h-full rounded-r-full"
              style={{ width: `${max > 0 ? (r.value / max) * 100 : 0}%`, minWidth: r.value > 0 ? 4 : 0, backgroundColor: color }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}
