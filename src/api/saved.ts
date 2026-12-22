import { getSessionUid } from '@/lib/authToken'

/**
 * Último resultado das consultas de mercado, guardado neste aparelho (localStorage) e separado por usuário.
 * A tela abre na hora com o que já foi visto e atualiza em segundo plano; se o proxy falhar ou a cota da brapi acabar,
 * o último dado continua na tela, com a hora dele. Vale também para os indicadores do Banco Central, que às vezes fica
 * fora do ar. Só dados públicos de mercado. A chave termina no uid, então sai junto com os outros dados do usuário
 * quando ele exclui a conta (ver accountData.ts).
 */
const PREFIX = 'prumo:mercado:'
/** Mais velho que isso não serve nem de referência. */
export const SAVED_MAX_AGE = 7 * 24 * 3600_000
/** Teto de consultas guardadas por usuário; acima disso saem as mais antigas. */
export const SAVED_MAX_ENTRIES = 120

export interface Saved<T> { at: number; data: T }

const storageKey = (uid: string, key: readonly unknown[]) => `${PREFIX}${JSON.stringify(key)}:${uid}`

function storage(): Storage | undefined {
  try { return window.localStorage } catch { return undefined }
}

export function readSaved<T>(key: readonly unknown[], now = Date.now(), maxAge = SAVED_MAX_AGE): Saved<T> | undefined {
  const uid = getSessionUid()
  const ls = storage()
  if (!uid || !ls) return undefined
  const k = storageKey(uid, key)
  try {
    const raw = ls.getItem(k)
    if (!raw) return undefined
    const saved = JSON.parse(raw) as Partial<Saved<T>> | null
    if (saved && typeof saved.at === 'number' && saved.data !== undefined && now - saved.at <= maxAge) return saved as Saved<T>
    ls.removeItem(k)
  } catch { /* conteúdo estragado ou armazenamento bloqueado: segue sem o dado salvo */ }
  return undefined
}

/** Deixa só as `keep` consultas mais recentes do usuário. */
function prune(ls: Storage, uid: string, keep: number) {
  const mine: string[] = []
  for (let i = 0; i < ls.length; i++) {
    const k = ls.key(i)
    if (k?.startsWith(PREFIX) && k.endsWith(`:${uid}`)) mine.push(k)
  }
  if (mine.length <= keep) return
  const savedAt = (k: string) => {
    try { return Number((JSON.parse(ls.getItem(k) ?? '') as Partial<Saved<unknown>>).at) || 0 } catch { return 0 }
  }
  const oldest = mine.map((k) => ({ k, at: savedAt(k) })).sort((a, b) => a.at - b.at).slice(0, mine.length - keep)
  for (const { k } of oldest) ls.removeItem(k)
}

export function writeSaved(key: readonly unknown[], data: unknown, now = Date.now()) {
  const uid = getSessionUid()
  const ls = storage()
  if (!uid || !ls) return
  const k = storageKey(uid, key)
  const entry = JSON.stringify({ at: now, data })
  try {
    ls.setItem(k, entry)
  } catch {
    // armazenamento cheio: abre espaço e tenta uma vez; sem espaço, a tela só não terá o dado salvo
    prune(ls, uid, SAVED_MAX_ENTRIES / 2)
    try { ls.setItem(k, entry) } catch { return }
  }
  prune(ls, uid, SAVED_MAX_ENTRIES)
}

/**
 * Opções do useQuery para uma consulta de mercado guardada no aparelho: começa pelo último dado salvo, com a hora
 * dele (o TanStack Query vê se já passou do `staleTime` e busca de novo), e salva cada resultado novo.
 * Com o dado salvo na tela, uma falha ao atualizar aparece como `isRefetchError` (e não como `isLoadingError`).
 */
export function savedQuery<T>(key: readonly unknown[], fetcher: () => Promise<T>, opts: { maxAge?: number } = {}) {
  let saved: Saved<T> | undefined | null = null
  const read = () => (saved === null ? (saved = readSaved<T>(key, Date.now(), opts.maxAge)) : saved)
  return {
    queryKey: key,
    queryFn: async () => {
      const data = await fetcher()
      writeSaved(key, data)
      return data
    },
    initialData: () => read()?.data,
    initialDataUpdatedAt: () => read()?.at,
  }
}
