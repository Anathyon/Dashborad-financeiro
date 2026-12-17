import { cn } from '@/lib/cn'
import { isIsoDateString } from '@/lib/dates'
import type { Period } from '@/lib/period'
import { inputClass } from './primitives'

/**
 * Duas datas, "De" e "Até", com as pontas incluídas. Data apagada no campo é ignorada (o período nunca fica
 * pela metade) e datas invertidas são trocadas de lugar.
 */
export function DateRangeFields({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const set = (edge: keyof Period, v: string) => {
    if (!isIsoDateString(v)) return
    const next = { ...value, [edge]: v }
    onChange(next.from <= next.to ? next : { from: next.to, to: next.from })
  }
  const field = 'block text-xs font-medium text-slate-600'
  return (
    <div role="group" aria-label="Período" className="flex flex-wrap items-end gap-2">
      <label className={field}>
        De
        <input type="date" className={cn(inputClass, 'mt-1 block w-auto')} value={value.from} max={value.to} onChange={(e) => set('from', e.target.value)} />
      </label>
      <label className={field}>
        Até
        <input type="date" className={cn(inputClass, 'mt-1 block w-auto')} value={value.to} min={value.from} onChange={(e) => set('to', e.target.value)} />
      </label>
    </div>
  )
}
