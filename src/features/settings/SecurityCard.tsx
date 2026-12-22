import { Copy, ShieldCheck, ShieldOff } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import { Button, Card, Field, inputClass } from '@/components/ui/primitives'
import { reauthenticate, usesPassword } from '@/features/account/accountData'
import { useAuth } from '@/features/auth/AuthProvider'
import {
  disableTotp, finishTotpSetup, formatSecretKey, isValidCode, mfaMessage, startTotpSetup, TOTP_ENABLED,
  useTotpEnrolledSince, type TotpSetup,
} from '@/features/auth/mfa'
import { TotpCodeField } from '@/features/auth/TotpCodeField'

const PASSWORD_ERRORS: Record<string, string> = {
  'auth/missing-password': 'Informe sua senha para confirmar.',
  'auth/wrong-password': 'Senha incorreta.',
  'auth/invalid-credential': 'Senha incorreta.',
  'auth/invalid-login-credentials': 'Senha incorreta.',
  'auth/popup-closed-by-user': 'Confirmação com o Google cancelada.',
  'auth/user-mismatch': 'Entre com a mesma conta Google desta conta do Prumo.',
}
const errorMessage = (e: unknown) => PASSWORD_ERRORS[(e as { code?: string }).code ?? ''] ?? mfaMessage(e)

type Mode = 'enable' | 'disable'

/** Verificação em duas etapas com aplicativo autenticador (só aparece com VITE_ENABLE_TOTP ou para quem já ativou). */
export function SecurityCard() {
  const { user, needsEmailVerification } = useAuth()
  const since = useTotpEnrolledSince(user)
  const dialog = useRef<HTMLDialogElement>(null)
  const [mode, setMode] = useState<Mode>('enable')
  const [status, setStatus] = useState<string | null>(null)
  if (!user || (!TOTP_ENABLED && !since)) return null

  const open = (next: Mode) => {
    setMode(next)
    setStatus(null)
    dialog.current?.showModal()
  }

  return (
    <Card title="Verificação em duas etapas">
      <div className="space-y-3 text-sm text-slate-600">
        <p>
          Além da senha, o login passa a pedir um código de 6 dígitos gerado por um aplicativo autenticador no seu celular
          (Google Authenticator, Microsoft Authenticator, 1Password, Authy e outros). Quem descobrir sua senha não entra sem o celular.
        </p>
        {since ? (
          <>
            <p className="flex items-center gap-2 font-medium text-emerald-700">
              <ShieldCheck size={16} aria-hidden /> Ativada desde {new Date(since).toLocaleDateString('pt-BR')}.
            </p>
            <Button type="button" variant="ghost" onClick={() => open('disable')} className="inline-flex items-center gap-2">
              <ShieldOff size={16} aria-hidden /> Desativar
            </Button>
          </>
        ) : needsEmailVerification ? (
          <p>Confirme seu e-mail para poder ativar (o aviso no topo da página reenvia a mensagem).</p>
        ) : (
          <Button type="button" onClick={() => open('enable')} className="inline-flex items-center gap-2">
            <ShieldCheck size={16} aria-hidden /> Ativar verificação em duas etapas
          </Button>
        )}
        {status && <p role="status" className="text-brand-700">{status}</p>}
      </div>
      <TotpDialog ref={dialog} mode={mode} onFinished={setStatus} />
    </Card>
  )
}

function TotpDialog({ ref, mode, onFinished }: { ref: RefObject<HTMLDialogElement | null>; mode: Mode; onFinished: (message: string) => void }) {
  const { user } = useAuth()
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [setup, setSetup] = useState<TotpSetup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  if (!user) return null
  const needsPassword = usesPassword(user)

  const reset = () => {
    setPassword('')
    setCode('')
    setSetup(null)
    setError(null)
    setBusy(false)
    setCopied(false)
  }
  const close = () => {
    ref.current?.close()
    reset()
  }
  const finish = (message: string) => {
    close()
    onFinished(message)
  }
  const fail = (e: unknown) => {
    setError(errorMessage(e))
    setCode('')
    setBusy(false)
  }

  // ativar, passo 1: confirma a identidade (o Firebase exige login recente) e gera a chave
  const confirmIdentity = () => {
    setBusy(true)
    setError(null)
    reauthenticate(user, needsPassword ? password : undefined)
      .then(() => startTotpSetup(user))
      .then((s) => { setSetup(s); setBusy(false) })
      .catch(fail)
  }
  // ativar, passo 2: o primeiro código do aplicativo prova que a chave foi cadastrada certa
  const enable = (s: TotpSetup) => {
    if (!isValidCode(code)) return setError('Informe os 6 dígitos do código.')
    setBusy(true)
    setError(null)
    return finishTotpSetup(user, s, code)
      .then(() => finish('Verificação em duas etapas ativada. Nos próximos logins, o Prumo vai pedir o código do aplicativo.'))
      .catch(fail)
  }
  const disable = () => {
    if (!isValidCode(code)) return setError('Informe os 6 dígitos do código.')
    setBusy(true)
    setError(null)
    return reauthenticate(user, needsPassword ? password : undefined, code)
      .then(() => disableTotp(user))
      .then((result) => finish(result === 'signed-out'
        ? 'Verificação em duas etapas desativada. Entre de novo com a sua senha.'
        : 'Verificação em duas etapas desativada.'))
      .catch(fail)
  }
  const copyKey = (key: string) => {
    navigator.clipboard?.writeText(key).then(() => setCopied(true), () => setCopied(false))
  }

  const submit = () => {
    if (mode === 'disable') return disable()
    if (setup) return enable(setup)
    return confirmIdentity()
  }

  const identity = needsPassword ? (
    <Field label="Sua senha">
      <input className={inputClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" disabled={busy} />
    </Field>
  ) : (
    <p className="text-sm text-slate-600">Ao confirmar, o Google vai pedir que você entre de novo.</p>
  )

  return (
    <dialog
      ref={ref}
      aria-labelledby="duas-etapas-dialogo"
      onCancel={(e) => { if (busy) e.preventDefault() }}
      onClose={reset}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-surface p-6 text-slate-900 shadow-xl ring-1 ring-slate-200 backdrop:bg-slate-950/60"
    >
      <h2 id="duas-etapas-dialogo" className="text-lg font-semibold">
        {mode === 'disable' ? 'Desativar a verificação em duas etapas' : 'Ativar a verificação em duas etapas'}
      </h2>
      <form className="mt-4 space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
        {mode === 'disable' && (
          <>
            <p className="text-sm text-slate-600">Sem ela, a sua conta volta a ser protegida só pela senha.</p>
            {identity}
            <TotpCodeField value={code} onChange={setCode} disabled={busy} />
          </>
        )}
        {mode === 'enable' && !setup && (
          <>
            <p className="text-sm text-slate-600">Primeiro, confirme que é você.</p>
            {identity}
          </>
        )}
        {mode === 'enable' && setup && (
          <>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-600">
              <li>Instale um aplicativo autenticador no celular, se ainda não tiver um.</li>
              <li>
                No aplicativo, adicione uma conta digitando a chave abaixo (tipo “baseada em tempo”). No próprio celular, você pode
                usar o link <a href={setup.uri} className="text-brand-700 underline">Abrir no aplicativo autenticador</a>.
              </li>
              <li>Digite o código de 6 dígitos que o aplicativo mostrar.</li>
            </ol>
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3">
              <code role="group" aria-label="Chave secreta" className="break-all font-mono text-sm text-slate-900">{formatSecretKey(setup.key)}</code>
              <button type="button" onClick={() => copyKey(setup.key)} className="ml-auto inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-brand-700 hover:bg-slate-100">
                <Copy size={14} aria-hidden /> {copied ? 'Chave copiada' : 'Copiar chave'}
              </button>
            </div>
            <p className="text-xs text-slate-500">Guarde a chave em lugar seguro: com ela você cadastra o Prumo de novo se trocar de celular.</p>
            <TotpCodeField value={code} onChange={setCode} disabled={busy} focusOnMount />
          </>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>Cancelar</Button>
          <Button type="submit" disabled={busy || (needsPassword && password === '' && !setup)}>
            {busy ? 'Aguarde…' : mode === 'disable' ? 'Desativar' : setup ? 'Ativar' : 'Continuar'}
          </Button>
        </div>
      </form>
    </dialog>
  )
}
