import {
  addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, updateDoc,
} from 'firebase/firestore'
import { firestore } from './firebase'

/** Repositório genérico para users/{uid}/{name}. Regras do Firestore garantem o isolamento. */
export function userCollection<T extends { id: string }>(uid: string, name: string, orderField?: string) {
  const ref = collection(firestore, 'users', uid, name)
  type Data = Omit<T, 'id'>
  return {
    subscribe(cb: (items: T[]) => void, onError?: (e: Error) => void) {
      const q = orderField ? query(ref, orderBy(orderField, 'desc')) : ref
      return onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T)), onError)
    },
    add: (data: Data) => addDoc(ref, data),
    update: (id: string, data: Partial<Data>) => updateDoc(doc(ref, id), data as Record<string, unknown>),
    remove: (id: string) => deleteDoc(doc(ref, id)),
  }
}
