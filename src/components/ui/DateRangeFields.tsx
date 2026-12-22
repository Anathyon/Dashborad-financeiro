import { useState } from 'react'
import { cn } from '@/lib/cn'
import { isIsoDateString } from '@/lib/dates'
import type { Period } from '@/lib/period'
import { inputClass } from './primitives'

/** Ao digitar o ano, o campo passa por 0002, 0020 e 0202 até chegar a 2027: nada disso é um período de verdade. */
const plausible = (iso: string) => isIsoDateString(iso) && iso >= '1900-01-01'

/**
 * Duas datas, "De" e "Até", com as pontas incluídas. Enquanto a pessoa digita, só datas completas e em ordem valem
 * na hora. Ao sair do campo, datas invertidas trocam de lugar, e uma data apagada ou incompleta volta à anterior
 * (o período nunca fica pela metade).
 */
export function DateRangeFields({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const [typing, setTyping] = useState<Period | null>(null)
  const shown = typing ?? value
  const type = (edge: keyof Period, v: string) => {
    const next = { ...shown, [edge]: v }
    setTyping(next)
    if (plausible(next.from) && plausible(next.to) && next.from <= next.to) onChange(next)
  }
  const done = () => {
    if (typing && plausible(typing.from) && plausible(typing.to) && typing.from > typing.to) onChange({ from: typing.to, to: typing.from })
    setTyping(null)
  }
  const field = 'block text-xs font-medium text-slate-600'
  return (
    <div role="group" aria-label="Período" className="flex flex-wrap items-end gap-2">
      <label className={field}>
        De
        <input type="date" className={cn(inputClass, 'mt-1 block w-auto')} value={shown.from} max={shown.to} onChange={(e) => type('from', e.target.value)} onBlur={done} />
      </label>
      <label className={field}>
        Até
        <input type="date" className={cn(inputClass, 'mt-1 block w-auto')} value={shown.to} min={shown.from} onChange={(e) => type('to', e.target.value)} onBlur={done} />
      </label>
    </div>
  )
}
