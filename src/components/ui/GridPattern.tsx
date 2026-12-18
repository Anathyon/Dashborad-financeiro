import { useId } from 'react'

/** Grade fina de fundo (decoração). O id do padrão é único: a grade pode aparecer mais de uma vez na página. */
export function GridPattern({ size = 32, className = 'opacity-[0.07]' }: { size?: number; className?: string }) {
  const id = `grade${useId().replace(/[^\w-]/g, '')}` // só caracteres seguros dentro de url(#...)
  return (
    <svg aria-hidden className={`pointer-events-none absolute inset-0 -z-10 size-full ${className}`}>
      <defs>
        <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
          <path d={`M${size} 0H0V${size}`} fill="none" stroke="#fff" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  )
}
