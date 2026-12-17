import {
  addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, writeBatch,
  type WriteBatch,
} from 'firebase/firestore'
import { normalizeDoc, prepareUpdate, sortItems, stripUndefined } from './docs'
import { firestore } from './firebase'

/**
 * Onde os dados vivem: na área pessoal (users/{uid}) ou numa casa compartilhada (households/{id}).
 * As regras do Firestore decidem quem pode acessar cada uma; aqui só se monta o caminho.
 */
export interface Workspace {
  kind: 'personal' | 'household'
  id: string
}

export const workspacePath = (w: Workspace) => [w.kind === 'personal' ? 'users' : 'households', w.id] as const

/** Coleções que também existem nas casas compartilhadas; as demais são sempre pessoais. */
export const SHARED_COLLECTIONS = ['transactions', 'accounts', 'transfers', 'budgets', 'goals', 'recurring', 'categories', 'importRules'] as const
export type SharedCollection = (typeof SHARED_COLLECTIONS)[number]
export const isSharedCollection = (name: string): name is SharedCollection => (SHARED_COLLECTIONS as readonly string[]).includes(name)

const BATCH_SIZE = 400 // o limite do Firestore é 500 operações por lote

/** Repositório de uma coleção do workspace. Toda escrita carimba createdAt/updatedAt com a hora do servidor. */
export function workspaceCollection<T extends { id: string }>(workspace: Workspace, name: string, orderField?: string) {
  const ref = collection(firestore, ...workspacePath(workspace), name)
  type Data = Omit<T, 'id' | 'createdAt' | 'updatedAt'>
  return {
    name,
    /**
     * `metadata: true` também avisa quando só a origem dos dados muda (do cache local para o servidor); `fromCache`
     * diz se os dados vieram só do cache (pode estar desatualizado, ou o aparelho estar sem rede).
     */
    subscribe(cb: (items: T[], meta: { fromCache: boolean }) => void, onError?: (e: Error) => void, opts: { metadata?: boolean } = {}) {
      const q = orderField ? query(ref, orderBy(orderField, 'desc')) : ref
      return onSnapshot(
        q,
        { includeMetadataChanges: opts.metadata === true },
        // 'estimate': uma escrita ainda não confirmada já traz a hora aproximada, em vez de null
        (snap) => cb(sortItems(snap.docs.map((d) => normalizeDoc<T>(d.id, d.data({ serverTimestamps: 'estimate' }))), orderField), { fromCache: snap.metadata.fromCache }),
        onError,
      )
    },
    /** Id novo para um documento, sem gravar nada (serve para ligar documentos antes de criá-los). */
    newId: () => doc(ref).id,
    add: (data: Data) => addDoc(ref, { ...stripUndefined(data), createdAt: serverTimestamp(), updatedAt: serverTimestamp() }),
    /** Cria um documento novo com id conhecido (o id não pode existir ainda: um segundo `create` seria recusado pelas regras). */
    create: (id: string, data: Data) => setDoc(doc(ref, id), { ...stripUndefined(data), createdAt: serverTimestamp(), updatedAt: serverTimestamp() }),
    /** Cria ou atualiza com id conhecido (ids determinísticos evitam duplicar em reexecuções). */
    upsert: (id: string, data: Data) => setDoc(doc(ref, id), { ...stripUndefined(data), updatedAt: serverTimestamp() }, { merge: true }),
    update: (id: string, data: Partial<Data>) => updateDoc(doc(ref, id), { ...prepareUpdate(data), updatedAt: serverTimestamp() }),
    remove: (id: string) => deleteDoc(doc(ref, id)),
    /**
     * Muitas escritas de uma vez, em lotes de até 400. Os lotes são enviados juntos (a escrita local é imediata,
     * como nas demais); a promessa só termina quando o servidor confirma tudo.
     */
    bulk(ops: { id?: string; data?: Partial<Data>; remove?: boolean }[]) {
      const batches: WriteBatch[] = []
      for (let i = 0; i < ops.length; i += BATCH_SIZE) {
        const batch = writeBatch(firestore)
        for (const op of ops.slice(i, i + BATCH_SIZE)) {
          if (op.remove && op.id) batch.delete(doc(ref, op.id))
          else if (op.data) {
            const stamped = { ...stripUndefined(op.data), updatedAt: serverTimestamp() }
            if (op.id) batch.set(doc(ref, op.id), stamped, { merge: true })
            else batch.set(doc(ref), { ...stamped, createdAt: serverTimestamp() })
          }
        }
        batches.push(batch)
      }
      return Promise.all(batches.map((b) => b.commit())).then(() => undefined)
    },
  }
}

export type Repo<T extends { id: string }> = ReturnType<typeof workspaceCollection<T>>
