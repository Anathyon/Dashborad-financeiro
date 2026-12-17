import { doc, serverTimestamp, Timestamp, writeBatch, type Firestore } from 'firebase/firestore'

/**
 * Casa compartilhada: os lotes de escrita de cada operação. Ficam separados (sem o Firebase do app) para os testes das
 * regras do Firestore gravarem exatamente o que o app grava. Cada lote é atômico: ou tudo entra, ou nada.
 */
export const MAX_HOUSEHOLD_NAME = 40
export const MAX_MEMBER_NAME = 60
/** validade do convite; as regras aceitam até 8 dias para tolerar o relógio adiantado do aparelho */
export const INVITE_DAYS = 7

export type HouseholdRole = 'owner' | 'member'

export interface WriteOp {
  path: string
  data?: Record<string, unknown>
  remove?: boolean
}

export const householdDoc = (hid: string) => `households/${hid}`
export const memberDoc = (hid: string, uid: string) => `households/${hid}/members/${uid}`
export const inviteDoc = (hid: string, code: string) => `households/${hid}/invites/${code}`
export const membershipDoc = (uid: string, hid: string) => `users/${uid}/memberships/${hid}`

const stamps = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp() })

/** Nome que os outros membros veem: o nome da conta, nunca o e-mail. */
export const memberName = (displayName: string | null | undefined) => (displayName?.trim() || 'Membro').slice(0, MAX_MEMBER_NAME)

export const cleanHouseholdName = (name: string) => name.trim().replace(/\s+/g, ' ').slice(0, MAX_HOUSEHOLD_NAME)

/** Cria a casa com quem criou como dono, e o vínculo na área pessoal dele. */
export function createHouseholdOps(uid: string, hid: string, name: string, displayName: string | null | undefined): WriteOp[] {
  return [
    { path: householdDoc(hid), data: { name, ownerId: uid, ...stamps() } },
    { path: memberDoc(hid, uid), data: { name: memberName(displayName), role: 'owner', ...stamps() } },
    { path: membershipDoc(uid, hid), data: { name, role: 'owner', ...stamps() } },
  ]
}

export function inviteOps(uid: string, hid: string, code: string, householdName: string, now = Date.now()): WriteOp[] {
  return [{
    path: inviteDoc(hid, code),
    data: { householdName, createdBy: uid, expiresAt: Timestamp.fromMillis(now + INVITE_DAYS * 86_400_000), ...stamps() },
  }]
}

/** Entra com o convite e o consome (convite é de uso único). */
export function joinOps(uid: string, hid: string, code: string, householdName: string, displayName: string | null | undefined): WriteOp[] {
  return [
    { path: memberDoc(hid, uid), data: { name: memberName(displayName), role: 'member', invite: code, ...stamps() } },
    { path: membershipDoc(uid, hid), data: { name: householdName, role: 'member', ...stamps() } },
    { path: inviteDoc(hid, code), remove: true },
  ]
}

/** Membro sai da casa (o dono só sai excluindo a casa). */
export const leaveOps = (uid: string, hid: string): WriteOp[] => [
  { path: memberDoc(hid, uid), remove: true },
  { path: membershipDoc(uid, hid), remove: true },
]

/** Renomeia a casa e o vínculo de quem renomeou (os dos outros membros se atualizam quando eles abrirem a casa). */
export const renameOps = (uid: string, hid: string, name: string): WriteOp[] => [
  { path: householdDoc(hid), data: { name, updatedAt: serverTimestamp() } },
  { path: membershipDoc(uid, hid), data: { name, updatedAt: serverTimestamp() } },
]

/** Último lote da exclusão da casa, depois de apagar os dados, os convites e os outros membros. */
export const closeHouseholdOps = (uid: string, hid: string): WriteOp[] => [
  { path: memberDoc(hid, uid), remove: true },
  { path: householdDoc(hid), remove: true },
  { path: membershipDoc(uid, hid), remove: true },
]

/** Grava um lote. Documentos com `data` são mesclados (merge), então servem tanto para criar quanto para atualizar. */
export async function commitOps(db: Firestore, ops: WriteOp[]) {
  const batch = writeBatch(db)
  for (const op of ops) {
    const ref = doc(db, op.path)
    if (op.remove) batch.delete(ref)
    else if (op.data) batch.set(ref, op.data, { merge: true })
  }
  await batch.commit()
}
