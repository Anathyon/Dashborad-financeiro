import {
  createUserWithEmailAndPassword, GoogleAuthProvider, onAuthStateChanged,
  sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut,
  updateProfile, type User,
} from 'firebase/auth'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { setIdTokenGetter } from '@/lib/authToken'
import { auth } from '@/lib/firebase'

interface AuthContextValue {
  user: User | null
  /** Nome de exibição; atualizado logo após o cadastro (updateProfile não dispara onAuthStateChanged). */
  displayName: string | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (name: string, email: string, password: string) => Promise<void>
  signInWithGoogle: () => Promise<void>
  resetPassword: (email: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [nameOverride, setNameOverride] = useState<{ uid: string; name: string } | null>(null)

  useEffect(() => {
    setIdTokenGetter(async () => (await auth.currentUser?.getIdToken()) ?? null)
    return () => setIdTokenGetter(null)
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
      await updateProfile(cred.user, { displayName: name })
      setNameOverride({ uid: cred.user.uid, name })
    },
    signInWithGoogle: async () => { await signInWithPopup(auth, new GoogleAuthProvider()) },
    resetPassword: (email) => sendPasswordResetEmail(auth, email),
    logout: () => signOut(auth),
  }), [user, loading, nameOverride])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth deve ser usado dentro de <AuthProvider>')
  return ctx
}
