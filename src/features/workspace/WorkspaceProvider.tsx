import type { User } from 'firebase/auth'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  forgetMembership, subscribeHousehold, subscribeMemberships, subscribeOwnMembership, syncMembershipName, type Membership,
} from '@/features/households/households'
import type { Workspace } from '@/lib/collection'

interface WorkspaceContextValue {
  /** onde ficam transações, contas, orçamentos e metas agora (a área pessoal ou uma casa compartilhada) */
  workspace: Workspace
  /** sempre a área pessoal do usuário: investimentos e proventos nunca são compartilhados */
  personal: Workspace
  /** casas de que a pessoa participa */
  households: Membership[]
  /** a casa aberta agora; null na área pessoal */
  current: Membership | null
  /** abre uma casa (pelo id) ou volta para a área pessoal (null) */
  switchTo: (householdId: string | null) => void
  /** aviso de que a pessoa saiu de uma casa sem ter pedido (foi removida ou a casa foi excluída) */
  notice: string | null
  dismissNotice: () => void
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

const storageKey = (uid: string) => `findash:workspace:${uid}`
const readSelection = (uid: string) => {
  try { return localStorage.getItem(storageKey(uid)) } catch { return null }
}
const writeSelection = (uid: string, id: string | null) => {
  try {
    if (id) localStorage.setItem(storageKey(uid), id)
    else localStorage.removeItem(storageKey(uid))
  } catch {
    // modo privado sem armazenamento: a escolha vale só nesta aba
  }
}

export function WorkspaceProvider({ user, children }: { user: User; children: ReactNode }) {
  const uid = user.uid
  const [memberships, setMemberships] = useState<{ uid: string; list: Membership[] } | null>(null)
  const [selected, setSelected] = useState<{ uid: string; id: string | null }>(() => ({ uid, id: readSelection(uid) }))
  const [notice, setNotice] = useState<string | null>(null)
  /** conta (uid) para a qual a espera pela lista de casas já passou do limite */
  const [waitExpired, setWaitExpired] = useState<string | null>(null)

  useEffect(
    // sem acesso aos vínculos (sem rede e sem cache), o app segue na área pessoal
    () => subscribeMemberships(uid, (list) => setMemberships({ uid, list }), () => setMemberships({ uid, list: [] })),
    [uid],
  )

  const list = memberships?.uid === uid ? memberships.list : null
  const selectedId = selected.uid === uid ? selected.id : readSelection(uid)
  const current = list?.find((m) => m.id === selectedId) ?? null
  const loaded = list !== null

  // Quem tinha uma casa aberta espera a lista de casas (do cache, normalmente na hora) para não abrir a área pessoal
  // e trocar logo em seguida; com rede ruim, a espera tem limite e o app abre na área pessoal até a lista chegar.
  useEffect(() => {
    if (loaded || !selectedId) return undefined
    const timer = window.setTimeout(() => setWaitExpired(uid), 5000)
    return () => window.clearTimeout(timer)
  }, [uid, loaded, selectedId])

  const switchTo = useCallback((id: string | null) => {
    writeSelection(uid, id)
    setSelected({ uid, id })
    setNotice(null)
  }, [uid])

  // Removida da casa (ou casa excluída): apaga o vínculo, volta para a área pessoal e avisa.
  const currentId = current?.id
  const currentName = current?.name
  useEffect(() => {
    if (!currentId || !currentName) return undefined
    return subscribeOwnMembership(currentId, uid, (member) => {
      if (member) return
      forgetMembership(uid, currentId).catch(() => undefined)
      writeSelection(uid, null)
      setSelected({ uid, id: null })
      setNotice(`Você não faz mais parte da casa “${currentName}”. Os dados dela continuam com os outros membros.`)
    })
  }, [uid, currentId, currentName])

  // O dono renomeou a casa: atualiza o nome no vínculo (o seletor lê de lá).
  useEffect(() => {
    if (!currentId || !currentName) return undefined
    return subscribeHousehold(currentId, (household) => {
      if (household && household.name && household.name !== currentName) syncMembershipName(uid, currentId, household.name).catch(() => undefined)
    }, () => undefined)
  }, [uid, currentId, currentName])

  const value = useMemo<WorkspaceContextValue>(() => {
    const personal: Workspace = { kind: 'personal', id: uid }
    return {
      workspace: currentId ? { kind: 'household', id: currentId } : personal,
      personal,
      households: list ?? [],
      current,
      switchTo,
      notice,
      dismissNotice: () => setNotice(null),
    }
  }, [uid, currentId, current, list, switchTo, notice])

  if (!loaded && selectedId && waitExpired !== uid) return <div className="grid min-h-screen place-items-center text-slate-500">Carregando…</div>
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useWorkspace() {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error('useWorkspace deve ser usado dentro de <WorkspaceProvider>')
  return ctx
}
