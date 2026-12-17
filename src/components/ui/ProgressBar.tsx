import { cn } from '@/lib/cn'

export type ProgressTone = 'ok' | 'warning' | 'over'

const FILL: Record<ProgressTone, string> = { ok: 'bg-brand-600', warning: 'bg-amber-500', over: 'bg-red-600' }

/**
 * Barra de progresso. `ratio` é a fração concluída (1 = 100%; passa de 1 quando estoura, e a barra fica cheia).
 * O estado nunca depende só da cor: quem usa a barra mostra o percentual e a mensagem em texto ao lado.
 */
export function ProgressBar({ ratio, label, tone = 'ok', className }: { ratio: number; label: string; tone?: ProgressTone; className?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)))
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className={cn('h-2 overflow-hidden rounded-full bg-slate-100', className)}>
      <div className={cn('h-full rounded-full', FILL[tone])} style={{ width: `${pct}%`, minWidth: ratio > 0 ? 4 : 0 }} />
    </div>
  )
}
