import { AlertTriangle, ArrowDown, ArrowUp, Minus, RefreshCw } from 'lucide-react'
import { cloneElement, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactElement, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { formatPct } from '@/lib/format'
import { friendlyError } from '@/lib/http'
import { useDocumentTitle } from '@/lib/useDocumentTitle'

/** Campo de formulário. Foco: contorno sólido de 2px (contraste de 3:1 ou mais), vermelho no campo com erro. */
export const inputClass =
  'w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-600 aria-[invalid=true]:border-red-500 aria-[invalid=true]:focus-visible:outline-red-600'

export function Card({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl bg-surface p-5 ring-1 ring-slate-200', className)}>
      {(title || action) && (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="font-semibold">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

/** Variação contra um período nomeado. O sentido vem de ícone + sinal, nunca só da cor. */
export interface Delta {
  /** variação em %, ou null quando não há base de comparação */
  pct: number | null
  /** se subir é bom (receita) ou ruim (despesa): define a cor */
  upIsGood: boolean
  /** ex.: "vs mês anterior" */
  versus: string
}

function DeltaLine({ pct, upIsGood, versus }: Delta) {
  if (pct === null) return <p className="mt-1 text-xs text-slate-500">Sem {versus.replace(/^vs /, '')} para comparar</p>
  const flat = Math.abs(pct) < 0.05
  const good = flat ? null : pct > 0 === upIsGood
  const Icon = flat ? Minus : pct > 0 ? ArrowUp : ArrowDown
  return (
    <p className={cn('mt-1 flex items-center gap-1 text-xs', good === null ? 'text-slate-500' : good ? 'text-emerald-700' : 'text-red-700')}>
      <Icon size={12} aria-hidden />
      <span>{flat ? 'Estável' : `${pct > 0 ? '+' : ''}${formatPct(pct, 1)}`} {versus}</span>
    </p>
  )
}

export function StatCard({ label, value, tone = 'neutral', hint, delta, loading }: {
  label: string; value: string; tone?: 'neutral' | 'good' | 'bad'; hint?: string; delta?: Delta; loading?: boolean
}) {
  return (
    // na impressão, borda de verdade no lugar do anel (a sombra do anel sai cortada na margem do papel)
    <div className="rounded-xl bg-surface p-4 ring-1 ring-slate-200 sm:p-5 print:border print:border-slate-200 print:ring-0">
      <p className="text-sm text-slate-500">{label}</p>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-32" />
      ) : (
        // Valores de sete dígitos ou mais ("R$ 1.234.567,80") encolhem a fonte; o anywhere é a rede de segurança
        // para números ainda maiores quebrarem em duas linhas em vez de sair do cartão.
        <p className={cn('mt-1 font-semibold tabular-nums [overflow-wrap:anywhere]', value.length > 13 ? 'text-base sm:text-xl' : 'text-xl sm:text-2xl', tone === 'good' && 'text-emerald-700', tone === 'bad' && 'text-red-600')}>{value}</p>
      )}
      {hint && !loading && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {delta && !loading && <DeltaLine {...delta} />}
    </div>
  )
}

export const Skeleton = ({ className }: { className?: string }) => (
  <div className={cn('animate-pulse rounded-md bg-slate-200', className)} aria-hidden />
)

/** Fallback amigável para qualquer erro de requisição, com opção de tentar de novo. */
export function ErrorState({ error, title, hint, onRetry, compact, children }: {
  error?: unknown
  /** substitui o título derivado do erro (ex.: falha ao salvar, que não é um erro de rede) */
  title?: string
  hint?: string
  onRetry?: () => void
  compact?: boolean
  children?: ReactNode
}) {
  const friendly = friendlyError(error)
  return (
    <div role="alert" className={cn('flex items-start gap-3 rounded-lg bg-amber-50 text-amber-900 ring-1 ring-amber-200', compact ? 'p-3 text-xs' : 'p-4 text-sm')}>
      <AlertTriangle size={compact ? 16 : 20} className="mt-0.5 shrink-0" aria-hidden />
      <div className="flex-1">
        <p className="font-medium">{title ?? friendly.title}</p>
        <p className="text-amber-800">{hint ?? friendly.hint}</p>
        {children}
        {onRetry && (
          <button type="button" onClick={onRetry} className="mt-2 inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline">
            <RefreshCw size={14} aria-hidden /> Tentar novamente
          </button>
        )}
      </div>
    </div>
  )
}

type A11yProps = { 'aria-invalid'?: boolean; 'aria-describedby'?: string; 'aria-label'?: string; id?: string }

/** Rótulo + mensagem de erro/ajuda. O erro fica fora do <label>, senão vira parte do nome do campo. */
function FieldShell({ label, error, hint, messageId, controlId, children }: {
  label: string; error?: string; hint?: string; messageId: string
  /** quando informado, o rótulo se liga ao controle por `for` em vez de envolvê-lo */
  controlId?: string; children: ReactNode
}) {
  return (
    <div className="space-y-1">
      {controlId ? (
        // O controle vem junto de outro elemento interativo (ex.: botão de mostrar senha). Um <label> que
        // envolvesse os dois faria o nome acessível do campo incluir o nome desse botão.
        <div className="space-y-1">
          <label htmlFor={controlId} className="block text-xs font-medium text-slate-600">{label}</label>
          {children}
        </div>
      ) : (
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-600">{label}</span>
          {children}
        </label>
      )}
      {error ? <p id={messageId} className="text-xs text-red-700">{error}</p>
        : hint ? <p id={messageId} className="text-xs text-slate-500">{hint}</p> : null}
    </div>
  )
}

/**
 * Campo de formulário. O filho é o <input>/<select> (que recebe aria-invalid/aria-describedby) ou,
 * quando o controle vem embrulhado em outro elemento, uma função que repassa essas props ao controle.
 */
export function Field({ label, error, hint, children }: {
  label: string; error?: string; hint?: string
  children: ReactElement<A11yProps> | ((a11y: A11yProps) => ReactElement)
}) {
  const messageId = useId()
  const controlId = useId()
  const a11y: A11yProps = { 'aria-invalid': error ? true : undefined, 'aria-describedby': error || hint ? messageId : undefined }
  // Um <label> que envolve um <select> inclui o texto de todas as opções ("Conta Sem conta Itaú Nubank"): o
  // aria-label dá ao campo o nome curto e exato, que é o que leitores de tela anunciam.
  if (typeof children !== 'function' && children.type === 'select') a11y['aria-label'] = label
  if (typeof children === 'function') {
    return <FieldShell label={label} error={error} hint={hint} messageId={messageId} controlId={controlId}>{children({ ...a11y, id: controlId })}</FieldShell>
  }
  return <FieldShell label={label} error={error} hint={hint} messageId={messageId}>{cloneElement(children, a11y)}</FieldShell>
}

/** Campo numérico controlado: aceita vazio durante a digitação. */
export function NumberField({ label, value, onChange, suffix, prefix, step = 'any', min = 0, error, hint, ...rest }: {
  label: string; value: number; onChange: (v: number) => void; suffix?: string; prefix?: string; step?: string; min?: number; error?: string; hint?: string
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'prefix' | 'step' | 'min'>) {
  const messageId = useId()
  return (
    <FieldShell label={label} error={error} hint={hint} messageId={messageId}>
      <div className="relative">
        {prefix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">{prefix}</span>}
        <input
          {...rest}
          type="number" inputMode="decimal" min={min} step={step}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className={cn(inputClass, prefix && 'pl-9', suffix && 'pr-14')}
          value={Number.isFinite(value) ? value : ''}
          onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">{suffix}</span>}
      </div>
    </FieldShell>
  )
}

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600'

export const Button = ({ variant = 'primary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }) => (
  <button
    {...p}
    className={cn(
      'rounded-lg px-4 py-2 text-sm font-semibold transition disabled:opacity-60',
      focusRing,
      variant === 'primary' && 'bg-primary text-white hover:bg-primary-hover',
      variant === 'ghost' && 'border border-slate-300 hover:bg-slate-50',
      variant === 'danger' && 'text-red-600 hover:bg-red-50',
      className,
    )}
  />
)

/** Botão em formato de pílula para alternar filtros/abas. `aria-pressed` diz ao leitor de tela qual está ativo. */
export function Chip({ active, activeClassName, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean; activeClassName?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      {...p}
      className={cn(
        'rounded-full px-4 py-1.5 text-sm font-medium ring-1',
        focusRing,
        active ? (activeClassName ?? 'bg-primary text-white ring-primary') : 'bg-surface text-slate-600 ring-slate-300 hover:bg-slate-50',
        className,
      )}
    />
  )
}

/** Título da página (h1) — também define o título da aba do navegador. */
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  useDocumentTitle(title)
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      {children}
    </header>
  )
}
