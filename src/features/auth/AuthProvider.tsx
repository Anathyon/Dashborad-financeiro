import {
  createUserWithEmailAndPassword, GoogleAuthProvider, onAuthStateChanged, sendEmailVerification,
  sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut,
  updateProfile, type User,
} from 'firebase/auth'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { recordConsent } from '@/features/legal/consent'
import { setIdTokenGetter, setUidGetter } from '@/lib/authToken'
import { auth } from '@/lib/firebase'

interface AuthContextValue {
  user: User | null
  /** Nome de exibição; atualizado logo após o cadastro (updateProfile não dispara onAuthStateChanged). */
  displayName: string | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (name: string, email: string, password: string) => Promise<void>
  /** `consent`: a pessoa marcou o aceite dos termos na tela de cadastro antes de escolher o Google */
  signInWithGoogle: (opts?: { consent?: boolean }) => Promise<void>
  resetPassword: (email: string) => Promise<void>
  logout: () => Promise<void>
  /** conta de e-mail e senha que ainda não confirmou o e-mail (contas do Google já vêm confirmadas) */
  needsEmailVerification: boolean
  resendVerification: () => Promise<void>
  /** relê a conta no servidor; devolve se o e-mail já foi confirmado */
  refreshVerification: () => Promise<boolean>
}

const usesPassword = (u: User) => u.providerData.some((p) => p.providerId === 'password')

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [nameOverride, setNameOverride] = useState<{ uid: string; name: string } | null>(null)
  // user.reload() atualiza o objeto no lugar (sem novo onAuthStateChanged): o estado guarda o resultado
  const [verified, setVerified] = useState<{ uid: string; value: boolean } | null>(null)

  useEffect(() => {
    setIdTokenGetter(async () => (await auth.currentUser?.getIdToken()) ?? null)
    setUidGetter(() => auth.currentUser?.uid ?? null)
    return () => { setIdTokenGetter(null); setUidGetter(null) }
  }, [])

  useEffect(
    () => onAuthStateChanged(auth, (u) => { setUser(u); setLoading(false) }),
    [],
  )

  const value = useMemo<AuthContextValue>(() => ({
    user,
    displayName: nameOverride && nameOverride.uid === user?.uid ? nameOverride.name : (user?.displayName ?? null),
    loading,
    signIn: async (email, password) => { await signInWithEmailAndPassword(auth, email, password) },
    signUp: async (name, email, password) => {
      const cred = await createUserWithEmailAndPassword(auth, email, password)
      // o aceite marcado no formulário e o e-mail de confirmação não seguram a entrada no app
      recordConsent(cred.user.uid).catch(() => undefined)
      sendEmailVerification(cred.user).catch(() => undefined)
      await updateProfile(cred.user, { displayName: name })
      setNameOverride({ uid: cred.user.uid, name })
    },
    signInWithGoogle: async (opts) => {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider())
      if (opts?.consent) recordConsent(cred.user.uid).catch(() => undefined)
    },
    resetPassword: (email) => sendPasswordResetEmail(auth, email),
    logout: () => signOut(auth),
    needsEmailVerification: user !== null && usesPassword(user) && !(verified?.uid === user.uid ? verified.value : user.emailVerified),
    resendVerification: async () => { if (auth.currentUser) await sendEmailVerification(auth.currentUser) },
    refreshVerification: async () => {
      const current = auth.currentUser
      if (!current) return false
      await current.reload()
      // token novo: a confirmação passa a valer também para as regras do banco e para o servidor de cotações
      if (current.emailVerified) await current.getIdToken(true)
      setVerified({ uid: current.uid, value: current.emailVerified })
      return current.emailVerified
    },
  }), [user, loading, nameOverride, verified])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth deve ser usado dentro de <AuthProvider>')
  return ctx
}
