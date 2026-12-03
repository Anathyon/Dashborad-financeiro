import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useAuth } from './AuthProvider'

const schema = z.object({
  name: z.string().optional(),
  email: z.email('E-mail inválido'),
  password: z.string().min(6, 'Mínimo de 6 caracteres'),
})
type Form = z.infer<typeof schema>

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
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: { pathname: string } } | null)?.from?.pathname ?? '/'
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const { register, handleSubmit, getValues, formState: { errors, isSubmitting } } =
    useForm<Form>({ resolver: zodResolver(schema) })

  if (user) return <Navigate to={from} replace />

  const run = async (fn: () => Promise<void>) => {
    setError(null); setInfo(null)
    try { await fn(); navigate(from, { replace: true }) }
    catch (e) {
      const code = (e as { code?: string }).code ?? ''
      setError(messages[code] ?? 'Não foi possível concluir. Tente novamente.')
    }
  }

  const onSubmit = handleSubmit((v) => {
    if (mode === 'signup' && (v.password.length < 8 || !/\d/.test(v.password) || !/[a-zA-Z]/.test(v.password))) {
      return setError('Use ao menos 8 caracteres, com letras e números.')
    }
    return run(() => (mode === 'login' ? signIn(v.email, v.password) : signUp(v.name?.trim() || 'Usuário', v.email, v.password)))
  })

  const onReset = async () => {
    const email = getValues('email')
    if (!email) return setError('Informe seu e-mail para recuperar a senha.')
    try { await resetPassword(email); setError(null); setInfo('Enviamos um link de recuperação ao seu e-mail.') }
    catch { setError('Não foi possível enviar o e-mail.') }
  }

  const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20'

  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 p-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <h1 className="text-2xl font-bold text-brand-700">FinDash</h1>
        <p className="text-sm text-slate-500">{mode === 'login' ? 'Entre na sua conta' : 'Crie sua conta gratuita'}</p>

        {mode === 'signup' && <input className={input} placeholder="Nome" {...register('name')} />}
        <div>
          <input className={input} type="email" placeholder="E-mail" autoComplete="email" {...register('email')} />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>
        <div>
          <input className={input} type="password" placeholder="Senha" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} {...register('password')} />
          {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
        </div>

        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {info && <p className="text-sm text-brand-700">{info}</p>}

        <button disabled={isSubmitting} className="w-full rounded-lg bg-brand-600 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
          {mode === 'login' ? 'Entrar' : 'Criar conta'}
        </button>
        <button type="button" onClick={() => run(signInWithGoogle)} className="w-full rounded-lg border border-slate-300 py-2 text-sm font-medium hover:bg-slate-50">
          Continuar com Google
        </button>

        <div className="flex justify-between text-xs text-slate-500">
          <button type="button" className="hover:underline" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
            {mode === 'login' ? 'Criar conta' : 'Já tenho conta'}
          </button>
          {mode === 'login' && <button type="button" className="hover:underline" onClick={onReset}>Esqueci a senha</button>}
        </div>
      </form>
    </div>
  )
}
