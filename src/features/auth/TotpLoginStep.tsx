import type { MultiFactorResolver } from 'firebase/auth'
import { ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { LEGAL_INFO } from '@/features/legal/legal'
import { isValidCode, mfaMessage, resolveTotp } from './mfa'
import { TotpCodeField } from './TotpCodeField'

/** Segunda etapa do login: a senha (ou o Google) já confirmou; falta o código do aplicativo autenticador. */
export function TotpLoginStep({ resolver, onBack, onDone }: {
  resolver: MultiFactorResolver
  /** volta para a tela de login (o pedido de código expira depois de alguns minutos) */
  onBack: (message?: string) => void
  /** login concluído (a tela de login já redireciona sozinha quando a conta entra) */
  onDone?: () => void
}) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = () => {
    if (!isValidCode(code)) return setError('Informe os 6 dígitos do código.')
    setBusy(true)
    setError(null)
    return resolveTotp(resolver, code)
      .then(() => onDone?.())
      .catch((e: unknown) => {
        const expired = (e as { code?: string }).code === 'auth/invalid-multi-factor-session'
        if (expired) return onBack(mfaMessage(e))
        setError(mfaMessage(e))
        setCode('')
        return setBusy(false)
      })
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); void submit() }}
      noValidate
      aria-labelledby="duas-etapas-titulo"
      className="w-full max-w-sm space-y-4 rounded-2xl bg-surface p-6 shadow-sm ring-1 ring-slate-200 sm:p-8"
    >
      <div className="flex items-center gap-2">
        <ShieldCheck size={28} className="text-brand-700" aria-hidden />
        <h1 id="duas-etapas-titulo" className="text-xl font-bold text-slate-900">Verificação em duas etapas</h1>
      </div>
      <p className="text-sm text-slate-600">Abra o aplicativo autenticador no celular e digite o código do FinDash.</p>
      <TotpCodeField value={code} onChange={setCode} disabled={busy} focusOnMount />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="w-full rounded-lg bg-primary py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60">
        {busy ? 'Confirmando…' : 'Confirmar'}
      </button>
      <button type="button" disabled={busy} onClick={() => onBack()} className="w-full py-2 text-xs text-slate-600 hover:underline disabled:opacity-60">
        Voltar e entrar com outra conta
      </button>
      <p className="text-xs text-slate-500">
        Perdeu o celular ou o aplicativo? Escreva para {LEGAL_INFO.contact} a partir do e-mail da conta para recuperar o acesso.
      </p>
    </form>
  )
}
