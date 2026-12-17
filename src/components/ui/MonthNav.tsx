import { ChevronLeft, ChevronRight } from 'lucide-react'
import { currentMonth, monthLabel, shiftMonth } from '@/lib/month'

const arrow = 'rounded-lg p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-600'

/**
 * Navegação de mês (‹ dezembro de 2026 ›). Substitui <input type="month">, que não existe no
 * Firefox nem no Safari de desktop (lá vira um campo de texto livre que quebra o filtro).
 */
export function MonthNav({ value, onChange }: { value: string; onChange: (month: string) => void }) {
  const label = monthLabel(value)
  return (
    <div role="group" aria-label="Mês" className="flex items-center gap-1">
      <button type="button" className={arrow} aria-label="Mês anterior" onClick={() => onChange(shiftMonth(value, -1))}>
        <ChevronLeft size={18} aria-hidden />
      </button>
      <span className="min-w-36 text-center text-sm font-medium" aria-live="polite">{label.charAt(0).toUpperCase() + label.slice(1)}</span>
      <button type="button" className={arrow} aria-label="Próximo mês" onClick={() => onChange(shiftMonth(value, 1))}>
        <ChevronRight size={18} aria-hidden />
      </button>
      {value !== currentMonth() && (
        <button type="button" onClick={() => onChange(currentMonth())} className="ml-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">
          Mês atual
        </button>
      )}
    </div>
  )
}
