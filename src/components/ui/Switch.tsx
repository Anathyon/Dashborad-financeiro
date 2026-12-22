import { useId } from 'react'
import { cn } from '@/lib/cn'

/** Interruptor liga/desliga (role="switch"): o rótulo é o nome; a descrição, a explicação lida em seguida. */
export function Switch({ checked, onChange, label, description, className }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; className?: string
}) {
  const id = useId()
  return (
    <div className={cn('flex items-start justify-between gap-3', className)}>
      <span className="min-w-0">
        <label htmlFor={id} className="block text-sm font-medium">{label}</label>
        {description && <span id={`${id}-d`} className="block text-xs text-slate-500">{description}</span>}
      </span>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-d` : undefined}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
          // desligado: contorno e bolinha com borda de 3:1 ou mais (só o cinza claro sumia no fundo branco)
          checked ? 'bg-primary' : 'bg-slate-300 ring-1 ring-inset ring-slate-500',
        )}
      >
        <span className={cn('inline-block size-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-5.5' : 'translate-x-0.5 ring-1 ring-slate-500')} />
      </button>
    </div>
  )
}
