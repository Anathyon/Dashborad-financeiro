import { MailWarning } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from './AuthProvider'

const HIDDEN_KEY = 'prumo:verify-email-hidden'
const RESEND_WAIT = 60 // segundos entre reenvios (o Firebase também limita)

// navegador com dados do site bloqueados: o sessionStorage lança erro, e o aviso só não fica escondido entre recargas
const readHidden = () => { try { return sessionStorage.getItem(HIDDEN_KEY) === '1' } catch { return false } }
const saveHidden = () => { try { sessionStorage.setItem(HIDDEN_KEY, '1') } catch { /* vale só até recarregar */ } }

/** Aviso discreto para confirmar o e-mail. Não bloqueia o uso; "Agora não" esconde até fechar a aba. */
export function EmailVerificationBanner() {
  const { user, needsEmailVerification, resendVerification, refreshVerification } = useAuth()
  const [hidden, setHidden] = useState(readHidden)
  const [message, setMessage] = useState<string | null>(null)
  const [wait, setWait] = useState(0)

  useEffect(() => {
    if (wait <= 0) return
    const id = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(id)
  }, [wait])

  if (!needsEmailVerification || hidden) return null

  const resend = () => {
    setWait(RESEND_WAIT)
    resendVerification()
      .then(() => setMessage('E-mail reenviado. Confira também a caixa de spam.'))
      .catch(() => setMessage('Não foi possível reenviar agora. Tente de novo em alguns minutos.'))
  }
  const check = () => {
    refreshVerification()
      .then((ok) => { if (!ok) setMessage('Ainda não consta a confirmação. Abra o link do e-mail e tente de novo.') })
      .catch(() => setMessage('Não foi possível verificar agora. Confira sua conexão.'))
  }
  const later = () => {
    saveHidden()
    setHidden(true)
  }

  return (
    <div className="mb-4 flex flex-wrap items-start gap-3 rounded-xl bg-amber-50 p-4 text-sm ring-1 ring-amber-200 print:hidden">
      <MailWarning size={18} className="mt-0.5 shrink-0 text-amber-700" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-amber-900">Confirme seu e-mail</p>
        <p className="text-amber-900 [overflow-wrap:anywhere]">
          Enviamos um link para {user?.email}. Com o e-mail confirmado fica mais seguro recuperar a conta se você esquecer a senha.
        </p>
        {message && <p role="status" className="mt-1 text-amber-900">{message}</p>}
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-medium text-amber-800">
          <button type="button" onClick={check} className="hover:underline">Já confirmei</button>
          <button type="button" onClick={resend} disabled={wait > 0} className="hover:underline disabled:opacity-60">
            {wait > 0 ? `Reenviar e-mail (${wait} s)` : 'Reenviar e-mail'}
          </button>
          <button type="button" onClick={later} className="hover:underline">Agora não</button>
        </div>
      </div>
    </div>
  )
}
