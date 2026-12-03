import { AlertTriangle, RefreshCw } from 'lucide-react'
import type { InputHTMLAttributes, ReactNode } from 'react'
import { friendlyError } from '@/lib/http'
import { cn } from '@/lib/cn'

export const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20'

export function Card({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl bg-white p-5 ring-1 ring-slate-200', className)}>
      {(title || action) && (
        <header className="mb-4 flex items-center justify-between gap-2">
          {title && <h3 className="font-semibold">{title}</h3>}
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

export function StatCard({ label, value, tone = 'neutral', hint }: { label: string; value: string; tone?: 'neutral' | 'good' | 'bad'; hint?: string }) {
  return (
    <div className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={cn('mt-1 text-2xl font-semibold tabular-nums', tone === 'good' && 'text-emerald-600', tone === 'bad' && 'text-red-600')}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  )
}

export const Skeleton = ({ className }: { className?: string }) => (
  <div className={cn('animate-pulse rounded-md bg-slate-200', className)} aria-hidden />
)

/** Fallback amigável para qualquer erro de requisição, com opção de tentar de novo. */
export function ErrorState({ error, onRetry, compact, children }: { error: unknown; onRetry?: () => void; compact?: boolean; children?: ReactNode }) {
  const { title, hint } = friendlyError(error)
  return (
    <div role="alert" className={cn('flex items-start gap-3 rounded-lg bg-amber-50 text-amber-900 ring-1 ring-amber-200', compact ? 'p-3 text-xs' : 'p-4 text-sm')}>
      <AlertTriangle size={compact ? 16 : 20} className="mt-0.5 shrink-0" />
      <div className="flex-1">
        <p className="font-medium">{title}</p>
        <p className="text-amber-800/80">{hint}</p>
        {children}
        {onRetry && (
          <button onClick={onRetry} className="mt-2 inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline">
            <RefreshCw size={14} /> Tentar novamente
          </button>
        )}
      </div>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      {children}
    </label>
  )
}

/** Campo numérico controlado: aceita vazio durante a digitação. */
export function NumberField({ label, value, onChange, suffix, prefix, step = 'any', min = 0 }: {
  label: string; value: number; onChange: (v: number) => void; suffix?: string; prefix?: string; step?: string; min?: number
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'prefix'>) {
  return (
    <Field label={label}>
      <div className="relative">
        {prefix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">{prefix}</span>}
        <input
          type="number" inputMode="decimal" min={min} step={step}
          className={cn(inputClass, prefix && 'pl-9', suffix && 'pr-12')}
          value={Number.isFinite(value) ? value : ''}
          onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">{suffix}</span>}
      </div>
    </Field>
  )
}

export const Button = ({ variant = 'primary', className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }) => (
  <button
    {...p}
    className={cn(
      'rounded-lg px-4 py-2 text-sm font-semibold transition disabled:opacity-60',
      variant === 'primary' && 'bg-brand-600 text-white hover:bg-brand-700',
      variant === 'ghost' && 'border border-slate-300 hover:bg-slate-50',
      variant === 'danger' && 'text-red-600 hover:bg-red-50',
      className,
    )}
  />
)

export const PageHeader = ({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) => (
  <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h2 className="text-2xl font-semibold">{title}</h2>
      {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
    </div>
    {children}
  </header>
)
