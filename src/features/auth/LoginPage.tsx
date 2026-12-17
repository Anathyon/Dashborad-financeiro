import { zodResolver } from '@hookform/resolvers/zod'
import type { MultiFactorResolver } from 'firebase/auth'
import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { Logo } from '@/components/ui/Logo'
import { Field, inputClass } from '@/components/ui/primitives'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { useAuth } from './AuthProvider'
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
      <main className="grid min-h-screen place-items-center bg-slate-50 p-4">
        <TotpLoginStep
          resolver={challenge}
          onBack={(message) => { setChallenge(null); setError(message ?? null); setInfo(null) }}
        />
      </main>
    )
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-4">
      <form onSubmit={onSubmit} noValidate className="w-full max-w-sm space-y-4 rounded-2xl bg-surface p-6 shadow-sm ring-1 ring-slate-200 sm:p-8">
        <div className="flex items-center gap-2">
          <Logo size={32} />
          <h1 className="text-2xl font-bold text-brand-700">FinDash</h1>
        </div>
        <p className="text-sm text-slate-500">{mode === 'login' ? 'Entre na sua conta' : 'Crie sua conta gratuita'}</p>

        {mode === 'signup' && (
          <Field label="Nome" error={errors.name?.message}>
            <input className={inputClass} autoComplete="name" placeholder="Como devemos te chamar?" {...register('name')} />
          </Field>
        )}
        <Field label="E-mail" error={errors.email?.message}>
          <input className={inputClass} type="email" inputMode="email" autoComplete="email" placeholder="voce@exemplo.com" {...register('email')} />
        </Field>
        <Field label="Senha" error={errors.password?.message} hint={mode === 'signup' ? PASSWORD_HINT : undefined}>
          {(a11y) => (
            <div className="relative">
              <input {...a11y} className={`${inputClass} pr-11`} type={showPassword ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} {...register('password')} />
              <button type="button" onClick={() => setShowPassword((s) => !s)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPassword}
                className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-2 text-slate-500 hover:text-slate-800">
                {showPassword ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
              </button>
            </div>
          )}
        </Field>

        {mode === 'signup' && (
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
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {info && <p role="status" className="text-sm text-brand-700">{info}</p>}

        <button disabled={busy} className="w-full rounded-lg bg-primary py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60">
          {busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Criar conta'}
        </button>
        <button type="button" disabled={busy} onClick={onGoogle} className="w-full rounded-lg border border-slate-300 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-60">
          Continuar com Google
        </button>

        <div className="flex justify-between text-xs text-slate-600">
          <button type="button" className="py-2 hover:underline" onClick={switchMode}>
            {mode === 'login' ? 'Criar conta' : 'Já tenho conta'}
          </button>
          {mode === 'login' && <button type="button" className="py-2 hover:underline" onClick={onReset}>Esqueci a senha</button>}
        </div>
        <nav aria-label="Documentos" className="flex justify-center gap-4 border-t border-slate-200 pt-3 text-xs text-slate-500">
          <Link to="/termos" className="hover:underline">Termos de uso</Link>
          <Link to="/privacidade" className="hover:underline">Privacidade</Link>
        </nav>
      </form>
    </main>
  )
}
