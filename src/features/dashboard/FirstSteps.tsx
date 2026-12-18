import { Check } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/primitives'
import { useAuth } from '@/features/auth/AuthProvider'
import { cn } from '@/lib/cn'
import { doneCount, hide, isHidden, STEPS, type StepState } from './firstSteps'

/** Cartão de primeiros passos: some quando tudo foi feito ou quando a pessoa oculta. */
export function FirstSteps({ state }: { state: StepState }) {
  const uid = useAuth().user?.uid ?? ''
  const [hidden, setHidden] = useState(() => isHidden(uid))
  const done = doneCount(state)
  if (hidden || done === STEPS.length) return null

  return (
    <Card
      title="Primeiros passos"
      action={
        <button type="button" onClick={() => { hide(uid); setHidden(true) }} className="rounded-lg px-2 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100">
          Ocultar
        </button>
      }
    >
      <div className="mb-4 flex items-center gap-3">
        <div aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-brand-600 transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${(done / STEPS.length) * 100}%` }} />
        </div>
        <p className="text-sm tabular-nums text-slate-600">{done} de {STEPS.length} concluídos</p>
      </div>
      <ol className="grid gap-3 sm:grid-cols-2">
        {STEPS.map((step, i) => {
          const ok = state[step.key]
          return (
            <li key={step.key} className={cn('flex gap-3 rounded-xl p-3 ring-1', ok ? 'bg-slate-50 ring-slate-200' : 'bg-surface ring-slate-200')}>
              <span
                aria-hidden
                className={cn('grid size-7 flex-none place-items-center rounded-full text-xs font-bold', ok ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-800 ring-1 ring-brand-200')}
              >
                {ok ? <Check size={14} strokeWidth={3} /> : i + 1}
              </span>
              <div className="min-w-0">
                <p className={cn('text-sm font-semibold', ok ? 'text-slate-500' : 'text-slate-900')}>
                  {ok ? step.done : step.todo}
                  {ok && <span className="sr-only"> (concluído)</span>}
                </p>
                {!ok && (
                  <>
                    <p className="text-sm text-slate-600">{step.detail}</p>
                    <Link to={step.action.to} className="mt-1 inline-block text-sm font-semibold text-brand-700 hover:underline">{step.action.label}</Link>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}
