import { deleteField, Timestamp, type DocumentData } from 'firebase/firestore'

/** Campos que o servidor preenche e que sempre voltam como número (milissegundos). */
export interface Stamped {
  createdAt?: number
  updatedAt?: number
}

/** Documento do Firestore → objeto da aplicação: Timestamps viram milissegundos. */
export function normalizeDoc<T>(id: string, data: DocumentData): T {
  const out: Record<string, unknown> = { id }
  for (const [key, value] of Object.entries(data)) out[key] = value instanceof Timestamp ? value.toMillis() : value
  return out as T
}

/** Para exportar: datas do Firestore viram texto ISO, em qualquer profundidade; o resto segue igual (JSON puro). */
export function toPlainJson(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString()
  if (Array.isArray(value)) return value.map(toPlainJson)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toPlainJson(v)]))
  return value
}

/** O Firestore recusa `undefined`: campos opcionais não preenchidos simplesmente não vão no documento. */
export function stripUndefined(data: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined))
}

/** Em atualizações, `undefined` significa "apague o campo" (senão o valor antigo ficaria para sempre). */
export function prepareUpdate(data: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === undefined ? deleteField() : v]))
}

type Row = { id: string } & Stamped & Record<string, unknown>

/**
 * Ordem da lista: pelo campo pedido (decrescente), depois pelo mais recém-criado e por fim pelo id, de modo que
 * lançamentos do mesmo dia aparecem na ordem em que foram feitos e a lista nunca "pula" entre atualizações.
 * Sem campo de ordenação, vale a ordem de criação (mais antigo primeiro).
 */
export function sortItems<T extends { id: string }>(items: T[], orderField?: string): T[] {
  const idOrder = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  return [...items].sort((a, b) => {
    const ra = a as unknown as Row
    const rb = b as unknown as Row
    if (orderField) {
      const x = String(ra[orderField] ?? '')
      const y = String(rb[orderField] ?? '')
      if (x !== y) return x < y ? 1 : -1
      return (rb.createdAt ?? 0) - (ra.createdAt ?? 0) || idOrder(rb.id, ra.id)
    }
    return (ra.createdAt ?? 0) - (rb.createdAt ?? 0) || idOrder(ra.id, rb.id)
  })
}
