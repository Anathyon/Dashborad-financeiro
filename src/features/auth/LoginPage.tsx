import { zodResolver } from '@hookform/resolvers/zod'
import type { MultiFactorResolver } from 'firebase/auth'
import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { Field, inputClass } from '@/components/ui/primitives'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { useAuth } from './AuthProvider'
import { AuthShell } from './AuthShell'
import { mfaMessage, totpChallenge } from './mfa'
import { authSchema, TERMS_RULE, type AuthForm, type AuthMode } from './schema'
import { TotpLoginStep } from './TotpLoginStep'

const PASSWORD_HINT = 'Mínimo de 8 caracteres, com letras e números'
const WRONG_CREDENTIALS = 'E-mail ou senha incorretos.'
const messages: Record<string, string> = {
  // O Firebase muda esses códigos entre versões/ambientes; todos significam o mesmo para o usuário.
  'auth/invalid-credential': WRONG_CREDENTIALS,
  'auth/invalid-login-credentials': WRONG_CREDENTIALS,
  'auth/wrong-password': WRONG_CREDENTIALS,
  'auth/user-not-found': WRONG_CREDENTIALS,
  'auth/email-already-in-use': 'Este e-mail já está cadastrado.',
  'auth/weak-password': 'Senha fraca. Use ao menos 8 caracteres, com letras e números.',
  'auth/invalid-email': 'E-mail inválido.',
  'auth/user-disabled': 'Esta conta foi desativada.',
  'auth/too-many-requests': 'Muitas tentativas. Tente novamente em instantes.',
  'auth/network-request-failed': 'Sem conexão. Verifique sua internet e tente novamente.',
  'auth/popup-closed-by-user': 'Login cancelado.',
  'auth/cancelled-popup-request': 'Login cancelado.',
  'auth/popup-blocked': 'O navegador bloqueou a janela de login. Libere pop-ups e tente de novo.',
}

export function LoginPage() {
  const { user, signIn, signUp, signInWithGoogle, resetPassword } = useAuth()
  // volta para onde a pessoa ia, com a query (o link de convite leva a casa e o código nela)
  const fromLocation = (useLocation().state as { from?: { pathname: string; search?: string } } | null)?.from
  const from = fromLocation ? `${fromLocation.pathname}${fromLocation.search ?? ''}` : '/'
  const [mode, setMode] = useState<AuthMode>('login')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  /** trava todos os botões enquanto uma autenticação está em andamento (evita dois pop-ups do Google) */
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  /** conta com verificação em duas etapas: a senha passou, falta o código do aplicativo */
  const [challenge, setChallenge] = useState<MultiFactorResolver | null>(null)
  const deleted = useSearchParams()[0].get('conta') === 'excluida'
  const { register, handleSubmit, getValues, clearErrors, setError: setFieldError, formState: { errors } } = useForm<AuthForm>({
    // o schema depende do modo (a senha forte só vale no cadastro)
    resolver: (values, context, options) => zodResolver(authSchema(mode))(values, context, options),
  })
  useDocumentTitle(mode === 'login' ? 'Entrar' : 'Criar conta')

  if (user) return <Navigate to={from} replace />

  const run = async (fn: () => Promise<void>) => {
    setError(null); setInfo(null); setBusy(true)
    // Sem navegar daqui: o <Navigate> acima leva adiante assim que o login acontece. Navegar depois do `await`
    // (o cadastro ainda salva o nome no servidor) desfazia o primeiro clique da pessoa no menu.
    try { await fn() }
    catch (e) {
      let resolver: MultiFactorResolver | null
      try { resolver = totpChallenge(e) } catch (unsupported) { setError(mfaMessage(unsupported)); return }
      if (resolver) { setChallenge(resolver); return }
      const code = (e as { code?: string }).code ?? ''
      setError(messages[code] ?? 'Não foi possível concluir. Tente novamente.')
    } finally { setBusy(false) }
  }

  const onSubmit = handleSubmit((v) =>
    run(() => (mode === 'login' ? signIn(v.email, v.password) : signUp(v.name?.trim() || 'Usuário', v.email, v.password))))

  // No cadastro, o aceite vale também para quem escolhe o Google; no login, quem ainda não aceitou vê o pedido ao entrar.
  const onGoogle = () => {
    if (mode === 'signup' && getValues('terms') !== true) return setFieldError('terms', { message: TERMS_RULE })
    return run(() => signInWithGoogle({ consent: mode === 'signup' }))
  }

  const switchMode = () => {
    setMode(mode === 'login' ? 'signup' : 'login')
    setError(null); setInfo(null); clearErrors()
  }

  const onReset = async () => {
    const email = getValues('email')?.trim()
    if (!z.email().safeParse(email).success) return setError('Informe um e-mail válido para recuperar a senha.')
    try { await resetPassword(email); setError(null); setInfo('Enviamos um link de recuperação ao seu e-mail.') }
    catch { setError('Não foi possível enviar o e-mail.') }
  }

  if (challenge) {
    return (
      <AuthShell>
        <TotpLoginStep
          resolver={challenge}
          onBack={(message) => { setChallenge(null); setError(message ?? null); setInfo(null) }}
        />
      </AuthShell>
    )
  }

  const login = mode === 'login'
  return (
    <AuthShell>
      <form onSubmit={onSubmit} noValidate aria-labelledby="entrada-titulo" className="w-full space-y-4 bg-surface">
        {/* key: o título troca com uma transição curta ao alternar entre entrar e criar conta */}
        <div key={mode} className="motion-safe:animate-fade-in">
          <h1 id="entrada-titulo" className="text-2xl font-bold tracking-tight text-slate-900">
            {login ? 'Entre na sua conta' : 'Crie sua conta gratuita'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {login ? 'Que bom ver você de novo.' : 'Leva menos de um minuto para começar.'}
          </p>
        </div>

        <button type="button" disabled={busy} onClick={onGoogle}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-surface py-2.5 text-sm font-medium text-slate-800 ring-1 ring-slate-300 transition-colors hover:bg-slate-50 disabled:opacity-60">
          <GoogleMark /> Continuar com Google
        </button>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span aria-hidden className="h-px flex-1 bg-slate-200" />
          ou com e-mail
          <span aria-hidden className="h-px flex-1 bg-slate-200" />
        </div>

        {!login && (
          <Field label="Nome" error={errors.name?.message}>
            <input className={inputClass} autoComplete="name" placeholder="Como devemos te chamar?" {...register('name')} />
          </Field>
        )}
        <Field label="E-mail" error={errors.email?.message}>
          <input className={inputClass} type="email" inputMode="email" autoComplete="email" placeholder="voce@exemplo.com" {...register('email')} />
        </Field>
        <Field label="Senha" error={errors.password?.message} hint={login ? undefined : PASSWORD_HINT}>
          {(a11y) => (
            <div className="relative">
              <input {...a11y} className={`${inputClass} pr-11`} type={showPassword ? 'text' : 'password'} autoComplete={login ? 'current-password' : 'new-password'} {...register('password')} />
              <button type="button" onClick={() => setShowPassword((s) => !s)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPassword}
                className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-2 text-slate-500 hover:text-slate-800">
                {showPassword ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
              </button>
            </div>
          )}
        </Field>
        {login && (
          <div className="-mt-2 flex justify-end">
            <button type="button" className="py-1 text-xs font-medium text-brand-700 hover:underline" onClick={onReset}>Esqueci a senha</button>
          </div>
        )}

        {!login && (
          <div className="space-y-1">
            <label className="flex items-start gap-2 text-sm text-slate-600">
              <input type="checkbox" className="mt-0.5 accent-brand-600" aria-invalid={errors.terms ? true : undefined} aria-describedby={errors.terms ? 'aceite-erro' : undefined} {...register('terms')} />
              <span>
                Li e aceito os <Link to="/termos" target="_blank" rel="noopener" className="text-brand-700 underline">Termos de uso</Link> e
                a <Link to="/privacidade" target="_blank" rel="noopener" className="text-brand-700 underline">Política de privacidade</Link>
              </span>
            </label>
            {errors.terms && <p id="aceite-erro" className="text-xs text-red-700">{errors.terms.message}</p>}
          </div>
        )}

        {deleted && !error && !info && <p role="status" className="text-sm text-brand-700">Sua conta e todos os seus dados foram excluídos.</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {info && <p role="status" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">{info}</p>}

        <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-primary-hover disabled:opacity-60">
          {busy ? 'Aguarde…' : login ? 'Entrar' : 'Criar conta'}
        </button>

        <p className="text-center text-sm text-slate-600">
          {login ? 'Ainda não tem conta?' : 'Já usa o FinDash?'}{' '}
          <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={switchMode}>
            {login ? 'Criar conta' : 'Já tenho conta'}
          </button>
        </p>
        <nav aria-label="Documentos" className="flex justify-center gap-4 border-t border-slate-200 pt-3 text-xs text-slate-500">
          <Link to="/termos" className="hover:underline">Termos de uso</Link>
          <Link to="/privacidade" className="hover:underline">Privacidade</Link>
        </nav>
      </form>
    </AuthShell>
  )
}

/** "G" colorido do botão de entrar com o Google, como pedem as regras de marca deles. */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}
