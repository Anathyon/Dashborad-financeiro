import {
  EmailAuthProvider, GoogleAuthProvider, deleteUser, reauthenticateWithCredential, reauthenticateWithPopup, type User,
} from 'firebase/auth'
import { clearIndexedDbPersistence, collection, getDocs, terminate, writeBatch } from 'firebase/firestore'
import { resolveTotp, totpChallenge } from '@/features/auth/mfa'
import { leaveAllHouseholds } from '@/features/households/households'
import { SHARED_COLLECTIONS } from '@/lib/collection'
import { toPlainJson } from '@/lib/docs'
import { firestore } from '@/lib/firebase'

/** Todas as coleções da área pessoal (users/{uid}/…): o que a exportação leva e a exclusão apaga. */
export const PERSONAL_COLLECTIONS = [...SHARED_COLLECTIONS, 'investments', 'dividends', 'prices', 'snapshots', 'consents', 'watchlist', 'memberships'] as const

const BATCH_SIZE = 400

export interface UserExport {
  formato: 'prumo-dados'
  versao: 1
  exportadoEm: string
  conta: { uid: string; nome: string | null; email: string | null; criadaEm: string | null; provedores: string[] }
  colecoes: Record<string, Record<string, unknown>[]>
}

/** Cópia de todos os dados da conta (portabilidade, LGPD art. 18, V). */
export async function exportUserData(user: Pick<User, 'uid' | 'displayName' | 'email' | 'metadata' | 'providerData'>): Promise<UserExport> {
  const entries = await Promise.all(PERSONAL_COLLECTIONS.map(async (name) => {
    const snap = await getDocs(collection(firestore, 'users', user.uid, name))
    return [name, snap.docs.map((d) => ({ id: d.id, ...(toPlainJson(d.data()) as Record<string, unknown>) }))] as const
  }))
  return {
    formato: 'prumo-dados',
    versao: 1,
    exportadoEm: new Date().toISOString(),
    conta: {
      uid: user.uid,
      nome: user.displayName,
      email: user.email,
      criadaEm: user.metadata.creationTime ? new Date(user.metadata.creationTime).toISOString() : null,
      provedores: user.providerData.map((p) => p.providerId),
    },
    colecoes: Object.fromEntries(entries),
  }
}

export const exportCount = (data: UserExport) => Object.values(data.colecoes).reduce((s, list) => s + list.length, 0)

export const usesPassword = (user: Pick<User, 'providerData'>) => user.providerData.some((p) => p.providerId === 'password')

/**
 * Confirma a identidade de novo (o Firebase exige login recente para excluir a conta ou mudar a verificação em duas etapas).
 * Com o aplicativo autenticador ativo, o código entra como segunda etapa; sem ele o erro é `prumo/totp-required`.
 */
export async function reauthenticate(user: User, password?: string, totpCode?: string) {
  try {
    if (usesPassword(user)) {
      if (!password || !user.email) throw Object.assign(new Error('senha ausente'), { code: 'auth/missing-password' })
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password))
    } else {
      await reauthenticateWithPopup(user, new GoogleAuthProvider())
    }
  } catch (e) {
    const resolver = totpChallenge(e)
    if (!resolver) throw e
    if (!totpCode) throw Object.assign(new Error('código ausente'), { code: 'prumo/totp-required' })
    await resolveTotp(resolver, totpCode)
  }
}

/** Apaga todos os documentos da área pessoal, em lotes de até 400. Devolve quantos foram apagados. */
export async function deleteUserData(uid: string, onProgress?: (deleted: number) => void): Promise<number> {
  const snaps = await Promise.all(PERSONAL_COLLECTIONS.map((name) => getDocs(collection(firestore, 'users', uid, name))))
  const refs = snaps.flatMap((snap) => snap.docs.map((d) => d.ref))
  const batches: { batch: ReturnType<typeof writeBatch>; size: number }[] = []
  for (let i = 0; i < refs.length; i += BATCH_SIZE) {
    const batch = writeBatch(firestore)
    const chunk = refs.slice(i, i + BATCH_SIZE)
    for (const ref of chunk) batch.delete(ref)
    batches.push({ batch, size: chunk.length })
  }
  let deleted = 0
  await Promise.all(batches.map(({ batch, size }) => batch.commit().then(() => {
    deleted += size
    onProgress?.(deleted)
  })))
  return deleted
}

/**
 * Exclusão completa: confirma a identidade, apaga os dados, apaga a conta e limpa o que ficou neste aparelho
 * (cópia offline do banco e preferências da conta). Depois disso a página precisa ser recarregada.
 */
export async function deleteAccount(user: User, opts: { password?: string; totpCode?: string; onProgress?: (deleted: number) => void } = {}) {
  await reauthenticate(user, opts.password, opts.totpCode)
  // casas criadas pela pessoa são excluídas (com os dados delas); das outras ela sai
  await leaveAllHouseholds(user.uid)
  await deleteUserData(user.uid, opts.onProgress)
  await deleteUser(user)
  try {
    // "findash:" é o prefixo de quando o app se chamava FinDash (public/theme-init.js migra, mas pode ter falhado)
    for (const key of Object.keys(localStorage)) {
      if ((key.startsWith('prumo:') || key.startsWith('findash:')) && key.endsWith(`:${user.uid}`)) localStorage.removeItem(key)
    }
    await terminate(firestore)
    await clearIndexedDbPersistence(firestore)
  } catch {
    // limpeza local é o melhor esforço: a conta e os dados no servidor já foram apagados
  }
}
