import { collection, doc, getDoc, getDocs, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore'
import { SHARED_COLLECTIONS } from '@/lib/collection'
import { firestore } from '@/lib/firebase'
import {
  closeHouseholdOps, commitOps, createHouseholdOps, inviteDoc, inviteOps, joinOps, leaveOps, memberDoc, membershipDoc, renameOps,
  type HouseholdRole,
} from './plan'

/** Casa de que a pessoa participa (vínculo guardado na área pessoal: users/{uid}/memberships/{hid}). */
export interface Membership {
  id: string
  name: string
  role: HouseholdRole
}

export interface Member {
  uid: string
  name: string
  role: HouseholdRole
}

export interface Invite {
  code: string
  householdName: string
  expiresAt: Date
}

const asRole = (v: unknown): HouseholdRole => (v === 'owner' ? 'owner' : 'member')
const toDate = (v: unknown) => (v && typeof (v as { toDate?: unknown }).toDate === 'function' ? (v as { toDate: () => Date }).toDate() : new Date(0))

export const newHouseholdId = () => doc(collection(firestore, 'households')).id
/** Código do convite: id aleatório do Firestore (20 caracteres, impossível de adivinhar). */
export const newInviteCode = (hid: string) => doc(collection(firestore, 'households', hid, 'invites')).id

export const inviteLink = (hid: string, code: string, origin = window.location.origin) =>
  `${origin}/convite?casa=${encodeURIComponent(hid)}&codigo=${encodeURIComponent(code)}`

// ----- leitura -----

export function subscribeMemberships(uid: string, cb: (list: Membership[]) => void, onError: (e: Error) => void) {
  return onSnapshot(collection(firestore, 'users', uid, 'memberships'), (snap) => {
    cb(snap.docs
      .map((d) => ({ id: d.id, name: String(d.get('name') ?? 'Casa'), role: asRole(d.get('role')) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))
  }, onError)
}

export function subscribeMembers(hid: string, cb: (list: Member[]) => void, onError: (e: Error) => void) {
  return onSnapshot(collection(firestore, 'households', hid, 'members'), (snap) => {
    cb(snap.docs
      .map((d) => ({ uid: d.id, name: String(d.get('name') ?? 'Membro'), role: asRole(d.get('role')) }))
      // dono primeiro, depois por nome
      .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name, 'pt-BR') : a.role === 'owner' ? -1 : 1)))
  }, onError)
}

/** Convites ainda válidos, do mais novo para o mais antigo (os vencidos não servem mais e ficam de fora). */
export function subscribeInvites(hid: string, cb: (list: Invite[]) => void, onError: (e: Error) => void) {
  return onSnapshot(collection(firestore, 'households', hid, 'invites'), (snap) => {
    const now = Date.now()
    cb(snap.docs
      .map((d) => ({ code: d.id, householdName: String(d.get('householdName') ?? ''), expiresAt: toDate(d.get('expiresAt')) }))
      .filter((i) => i.expiresAt.getTime() > now)
      .sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime()))
  }, onError)
}

/** Nome atual da casa (o dono pode ter renomeado) e quem é o dono. */
export function subscribeHousehold(hid: string, cb: (h: { name: string; ownerId: string } | null) => void, onError: (e: Error) => void) {
  return onSnapshot(doc(firestore, 'households', hid), (snap) => {
    cb(snap.exists() ? { name: String(snap.get('name') ?? ''), ownerId: String(snap.get('ownerId') ?? '') } : null)
  }, onError)
}

/**
 * Se a pessoa ainda é membro da casa. Só avisa "não é" quando o servidor confirma (o cache local pode estar
 * atrasado, por exemplo logo depois de entrar).
 */
export function subscribeOwnMembership(hid: string, uid: string, cb: (member: boolean) => void) {
  return onSnapshot(doc(firestore, memberDoc(hid, uid)), { includeMetadataChanges: true }, (snap) => {
    if (snap.exists()) cb(true)
    else if (!snap.metadata.fromCache) cb(false)
  }, () => undefined)
}

/**
 * Convite pelo link; null quando não existe, já foi usado ou venceu. Falha de conexão é outra coisa (o convite pode
 * valer): o erro segue para quem chamou mostrar "tente de novo" em vez de "convite inválido".
 */
export async function readInvite(hid: string, code: string): Promise<Invite | null> {
  const snap = await getDoc(doc(firestore, inviteDoc(hid, code)))
  if (!snap.exists()) return null
  const invite = { code, householdName: String(snap.get('householdName') ?? 'Casa'), expiresAt: toDate(snap.get('expiresAt')) }
  return invite.expiresAt.getTime() > Date.now() ? invite : null
}

export async function isMemberOf(hid: string, uid: string) {
  try {
    return (await getDoc(doc(firestore, memberDoc(hid, uid)))).exists()
  } catch {
    return false
  }
}

// ----- escrita -----

export async function createHousehold(uid: string, name: string, displayName: string | null) {
  const hid = newHouseholdId()
  await commitOps(firestore, createHouseholdOps(uid, hid, name, displayName))
  return hid
}

export async function createInvite(uid: string, hid: string, householdName: string) {
  const code = newInviteCode(hid)
  await commitOps(firestore, inviteOps(uid, hid, code, householdName))
  return code
}

export const revokeInvite = (hid: string, code: string) => commitOps(firestore, [{ path: inviteDoc(hid, code), remove: true }])

export const joinHousehold = (uid: string, hid: string, invite: Invite, displayName: string | null) =>
  commitOps(firestore, joinOps(uid, hid, invite.code, invite.householdName, displayName))

export const leaveHousehold = (uid: string, hid: string) => commitOps(firestore, leaveOps(uid, hid))

export const removeMember = (hid: string, uid: string) => commitOps(firestore, [{ path: memberDoc(hid, uid), remove: true }])

export const renameHousehold = (uid: string, hid: string, name: string) => commitOps(firestore, renameOps(uid, hid, name))

/** Vínculo de quem foi removido da casa (ou cuja casa foi excluída): some do seletor. */
export const forgetMembership = (uid: string, hid: string) => commitOps(firestore, [{ path: membershipDoc(uid, hid), remove: true }])

/** Mantém o nome do vínculo igual ao da casa (o dono pode ter renomeado). */
export const syncMembershipName = (uid: string, hid: string, name: string) =>
  commitOps(firestore, [{ path: membershipDoc(uid, hid), data: { name, updatedAt: serverTimestamp() } }])

const BATCH_SIZE = 400

/**
 * Exclui a casa: os dados das coleções compartilhadas, os convites e os outros membros; por último o próprio
 * membro, a casa e o vínculo (nessa ordem, porque apagar os dados exige ainda ser membro).
 */
export async function deleteHousehold(uid: string, hid: string, onProgress?: (deleted: number) => void) {
  const base = ['households', hid] as const
  const [data, invites, members] = await Promise.all([
    Promise.all(SHARED_COLLECTIONS.map((name) => getDocs(collection(firestore, ...base, name)))),
    getDocs(collection(firestore, ...base, 'invites')),
    getDocs(collection(firestore, ...base, 'members')),
  ])
  const refs = [...data.flatMap((s) => s.docs), ...invites.docs, ...members.docs.filter((d) => d.id !== uid)].map((d) => d.ref)
  let deleted = 0
  const batches = []
  for (let i = 0; i < refs.length; i += BATCH_SIZE) {
    const batch = writeBatch(firestore)
    const chunk = refs.slice(i, i + BATCH_SIZE)
    for (const ref of chunk) batch.delete(ref)
    batches.push(batch.commit().then(() => { deleted += chunk.length; onProgress?.(deleted) }))
  }
  await Promise.all(batches)
  await commitOps(firestore, closeHouseholdOps(uid, hid))
}

/** Na exclusão da conta: apaga as casas que a pessoa criou e sai das outras. */
export async function leaveAllHouseholds(uid: string) {
  const snap = await getDocs(collection(firestore, 'users', uid, 'memberships'))
  await Promise.all(snap.docs.map(async (d) => {
    // a casa já foi excluída ou a pessoa já tinha sido removida: só sobrou o vínculo
    if (!(await isMemberOf(d.id, uid))) return forgetMembership(uid, d.id)
    return d.get('role') === 'owner' ? deleteHousehold(uid, d.id) : leaveHousehold(uid, d.id)
  }))
}
