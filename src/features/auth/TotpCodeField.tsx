import { useEffect, useRef } from 'react'
import { Field, inputClass } from '@/components/ui/primitives'
import { cleanCode } from './mfa'

/** Campo do código de 6 dígitos do aplicativo autenticador (o celular oferece o teclado numérico e o preenchimento automático). */
export function TotpCodeField({ value, onChange, disabled, focusOnMount = false, label = 'Código do aplicativo autenticador', error }: {
  value: string
  onChange: (code: string) => void
  disabled?: boolean
  /** leva o foco ao campo quando ele aparece (passo novo da tela) */
  focusOnMount?: boolean
  label?: string
  error?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (focusOnMount) input.current?.focus() }, [focusOnMount])
  return (
    <Field label={label} hint="6 dígitos; o código muda a cada 30 segundos" error={error}>
      {(a11y) => (
        <input
          {...a11y}
          ref={input}
          className={`${inputClass} font-mono tracking-[0.3em]`}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          placeholder="000000"
          value={value}
          onChange={(e) => onChange(cleanCode(e.target.value))}
          disabled={disabled}
        />
      )}
    </Field>
  )
}
