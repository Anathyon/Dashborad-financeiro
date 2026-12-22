import { Download, Trash2 } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, Field, inputClass } from '@/components/ui/primitives'
import { deleteAccount, exportCount, exportUserData, usesPassword } from '@/features/account/accountData'
import { useAuth } from '@/features/auth/AuthProvider'
import { isValidCode, MFA_ERRORS, useTotpEnrolledSince } from '@/features/auth/mfa'
import { TotpCodeField } from '@/features/auth/TotpCodeField'
import { todayIso } from '@/lib/dates'
import { downloadTextFile } from '@/lib/download'

const CONFIRM_WORD = 'EXCLUIR'

const deleteErrors: Record<string, string> = {
  'auth/missing-password': 'Informe sua senha para confirmar.',
  'auth/wrong-password': 'Senha incorreta.',
  'auth/invalid-credential': 'Senha incorreta.',
  'auth/invalid-login-credentials': 'Senha incorreta.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.',
  'auth/popup-closed-by-user': 'Confirmação com o Google cancelada.',
  'auth/network-request-failed': 'Sem conexão. A exclusão precisa de internet.',
  'auth/user-mismatch': 'Entre com a mesma conta Google desta conta do Prumo.',
  ...MFA_ERRORS,
}

/** Seus dados (LGPD): baixar uma cópia de tudo e excluir a conta. */
export function DataCard() {
  const { user } = useAuth()
  const [exporting, setExporting] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  if (!user) return null

  const download = () => {
    setExporting(true)
    setStatus(null)
    exportUserData(user)
      .then((data) => {
        downloadTextFile(`prumo-dados-${todayIso()}.json`, JSON.stringify(data, null, 2), 'application/json;charset=utf-8')
        setStatus(`Arquivo gerado com ${exportCount(data)} registro(s).`)
      })
      .catch(() => setStatus('Não foi possível gerar o arquivo agora. Confira sua conexão e tente de novo.'))
      .finally(() => setExporting(false))
  }

  return (
    <Card title="Seus dados">
      <div className="space-y-4 text-sm text-slate-600">
        <div>
          <p>Baixe uma cópia de tudo o que está na sua conta (lançamentos, contas, orçamentos, metas, investimentos e demais registros) em um arquivo JSON.</p>
          <Button type="button" variant="ghost" onClick={download} disabled={exporting} className="mt-2 inline-flex items-center gap-2">
            <Download size={16} aria-hidden /> {exporting ? 'Gerando arquivo…' : 'Baixar meus dados'}
          </Button>
          {status && <p role="status" className="mt-2">{status}</p>}
        </div>
        <div className="border-t border-slate-200 pt-4">
          <p>Excluir a conta apaga para sempre os seus dados e o seu login. Não dá para desfazer: se quiser guardar algo, baixe seus dados antes.</p>
          <Button type="button" variant="danger" onClick={() => dialog.current?.showModal()} className="mt-2 inline-flex items-center gap-2">
            <Trash2 size={16} aria-hidden /> Excluir minha conta
          </Button>
        </div>
        <p className="text-xs text-slate-500">
          Saiba como tratamos seus dados na <Link to="/privacidade" className="text-brand-700 underline">Política de privacidade</Link> e
          nos <Link to="/termos" className="text-brand-700 underline">Termos de uso</Link>.
        </p>
      </div>
      <DeleteAccountDialog ref={dialog} />
    </Card>
  )
}

function DeleteAccountDialog({ ref }: { ref: RefObject<HTMLDialogElement | null> }) {
  const { user } = useAuth()
  const [word, setWord] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  /** a conta pediu o código na confirmação (o 2FA pode ter sido ativado em outro aparelho) */
  const [askedCode, setAskedCode] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const totpSince = useTotpEnrolledSince(user)
  if (!user) return null
  const needsPassword = usesPassword(user)
  const needsCode = totpSince !== null || askedCode
  const busy = progress !== null

  // a senha e o código não ficam no formulário depois de fechar (pelo botão, pelo Esc ou pelo navegador)
  const clear = () => {
    setWord('')
    setPassword('')
    setCode('')
    setError(null)
  }
  const close = () => {
    ref.current?.close()
    clear()
  }

  const confirm = () => {
    setError(null)
    setProgress('Confirmando sua identidade…')
    deleteAccount(user, {
      password: needsPassword ? password : undefined,
      totpCode: needsCode ? code : undefined,
      onProgress: (n) => setProgress(`Apagando dados… ${n} registro(s)`),
    })
      .then(() => window.location.replace('/login?conta=excluida'))
      .catch((e: unknown) => {
        const errorCode = (e as { code?: string }).code ?? ''
        if (errorCode === 'prumo/totp-required') setAskedCode(true)
        setError(deleteErrors[errorCode] ?? 'Não foi possível concluir a exclusão. Tente de novo; o que já foi apagado não volta.')
        setCode('')
        setProgress(null)
      })
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="excluir-titulo"
      onCancel={(e) => { if (busy) e.preventDefault() }}
      onClose={clear}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl bg-surface p-6 text-slate-900 shadow-xl ring-1 ring-slate-200 backdrop:bg-slate-950/60"
    >
      <h2 id="excluir-titulo" className="text-lg font-semibold">Excluir conta</h2>
      <p className="mt-2 text-sm text-slate-600">
        Serão apagados todos os seus lançamentos, contas, orçamentos, metas, recorrências, categorias, investimentos, proventos e o seu login
        ({user.email}). As casas compartilhadas que você criou também são excluídas, com os dados delas; das outras, você sai.
        Esta ação não pode ser desfeita.
      </p>
      <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); confirm() }}>
        <Field label={`Digite ${CONFIRM_WORD} para confirmar`}>
          <input className={inputClass} value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" disabled={busy} />
        </Field>
        {needsPassword ? (
          <Field label="Sua senha">
            <input className={inputClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" disabled={busy} />
          </Field>
        ) : (
          <p className="text-sm text-slate-600">Ao confirmar, o Google vai pedir que você entre de novo.</p>
        )}
        {needsCode && <TotpCodeField value={code} onChange={setCode} disabled={busy} />}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {progress && <p role="status" className="text-sm text-slate-600">{progress}</p>}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>Cancelar</Button>
          <Button type="submit" disabled={busy || word.trim().toUpperCase() !== CONFIRM_WORD || (needsPassword && password === '') || (needsCode && !isValidCode(code))} className="bg-negative text-white hover:bg-negative">
            Excluir conta definitivamente
          </Button>
        </div>
      </form>
    </dialog>
  )
}
