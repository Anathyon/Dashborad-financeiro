import { useState } from 'react'
import { cn } from '@/lib/cn'

/**
 * Ícone do ativo (só do domínio da brapi, conferido no proxy). Sem ícone, ou se ele não carregar, mostra as
 * iniciais do código. Decorativo: o código e o nome estão sempre escritos ao lado.
 */
export function AssetLogo({ symbol, logo, size = 36, className }: { symbol: string; logo?: string; size?: number; className?: string }) {
  const [failed, setFailed] = useState<string>()
  const box = cn('shrink-0 overflow-hidden rounded-lg ring-1 ring-slate-200', className)
  if (logo && failed !== logo) {
    return (
      <img
        src={logo} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="no-referrer"
        onError={() => setFailed(logo)}
        className={cn(box, 'bg-white object-contain p-0.5')}
        style={{ width: size, height: size }}
      />
    )
  }
  return (
    <span aria-hidden className={cn(box, 'flex items-center justify-center bg-brand-50 font-bold text-brand-700')} style={{ width: size, height: size, fontSize: Math.round(size * 0.32) }}>
      {symbol.slice(0, 4)}
    </span>
  )
}
