import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { userCollection } from './collection'

export function useUserCollection<T extends { id: string }>(name: string, orderField?: string) {
  const { user } = useAuth()
  const repo = useMemo(() => (user ? userCollection<T>(user.uid, name, orderField) : null), [user, name, orderField])
  const [items, setItems] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    if (!repo) return
    return repo.subscribe(
      (data) => { setItems(data); setLoading(false) },
      (e) => { setError(e); setLoading(false) },
    )
  }, [repo])

  return { items, loading, error, repo }
}
