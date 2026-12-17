import { workspaceCollection } from '@/lib/collection'
import { LEGAL_VERSION } from './legal'

/** Registro do aceite: users/{uid}/consents/{versão}, só com as datas carimbadas pelo servidor. */
export interface Consent { id: string; createdAt?: Date }

/**
 * Quem aceitou nesta aba (no cadastro ou no aviso): o pedido de aceite não reaparece enquanto a gravação ainda
 * não voltou do banco. Fica também no sessionStorage porque a gravação pode se perder num recarregamento logo
 * após o cadastro (antes de o Firestore abrir o cache local); nesse caso o ConsentGate grava de novo.
 */
const acceptedNow = new Set<string>()
const sessionKey = (uid: string) => `findash:aceite:${uid}`

export function acceptedThisSession(uid: string): boolean {
  if (acceptedNow.has(uid)) return true
  try {
    return sessionStorage.getItem(sessionKey(uid)) === LEGAL_VERSION
  } catch {
    return false // navegador sem armazenamento de sessão: vale só a memória
  }
}

/** Grava o aceite da versão vigente. Uma segunda gravação da mesma versão é recusada pelas regras (e ignorada). */
export function recordConsent(uid: string): Promise<void> {
  acceptedNow.add(uid)
  try {
    sessionStorage.setItem(sessionKey(uid), LEGAL_VERSION)
  } catch {
    // sem armazenamento de sessão: a memória basta até a página recarregar
  }
  return workspaceCollection<Consent>({ kind: 'personal', id: uid }, 'consents').create(LEGAL_VERSION, {})
}

const rerecorded = new Set<string>()
const seen = new Set<string>()

/** O aceite vigente apareceu (no cache ou no servidor) nesta página. */
export function noteConsentSeen(uid: string): void {
  seen.add(uid)
}

/**
 * Aceite dado nesta aba que o servidor diz não ter recebido: grava de novo, uma vez por carregamento da página
 * (se falhar de novo, o aviso volta a ser pedido no próximo acesso). Só vale para a gravação que nunca chegou:
 * um aceite que já apareceu e depois sumiu (conta excluída, dados apagados) não é recriado.
 */
export function rerecordConsent(uid: string): void {
  if (seen.has(uid) || rerecorded.has(uid)) return
  rerecorded.add(uid)
  recordConsent(uid).catch(() => undefined)
}

export const hasCurrentConsent = (consents: readonly Consent[]) => consents.some((c) => c.id === LEGAL_VERSION)
