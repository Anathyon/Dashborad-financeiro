import { useEffect, useMemo, useState } from 'react'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { isSharedCollection, workspaceCollection, type Repo } from './collection'

interface Snapshot<T extends { id: string }> {
  /** de qual repositório (workspace + coleção) vieram os dados */
  repo: Repo<T> | null
  items: T[]
  error: Error | null
  fromCache: boolean
}

/** Só o repositório (para gravar), sem assinar a coleção: quem só escreve não precisa receber todos os documentos. */
export function useRepo<T extends { id: string }>(name: string, orderField?: string) {
  const { workspace, personal } = useWorkspace()
  const target = isSharedCollection(name) ? workspace : personal
  return useMemo<Repo<T>>(
    () => workspaceCollection<T>({ kind: target.kind, id: target.id }, name, orderField),
    [target.kind, target.id, name, orderField],
  )
}

/**
 * Assina uma coleção do usuário: a do workspace atual quando ela pode ser compartilhada (transações, contas...)
 * e sempre a pessoal quando não pode (investimentos). `repo` serve para gravar; `items` já vem ordenado.
 * Ao trocar de workspace os dados do anterior nunca aparecem: `loading` volta a true até o primeiro retorno.
 */
export function useCollection<T extends { id: string }>(name: string, orderField?: string, opts: { metadata?: boolean } = {}) {
  const repo = useRepo<T>(name, orderField)
  const metadata = opts.metadata === true
  const [snapshot, setSnapshot] = useState<Snapshot<T>>({ repo: null, items: [], error: null, fromCache: true })

  useEffect(
    () => repo.subscribe(
      (items, meta) => setSnapshot({ repo, items, error: null, fromCache: meta.fromCache }),
      (error) => setSnapshot({ repo, items: [], error, fromCache: false }),
      { metadata },
    ),
    [repo, metadata],
  )

  const current = snapshot.repo === repo
  return { items: current ? snapshot.items : [], loading: !current, error: current ? snapshot.error : null, fromCache: !current || snapshot.fromCache, repo }
}
