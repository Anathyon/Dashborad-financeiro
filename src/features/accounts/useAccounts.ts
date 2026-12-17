import { useMemo } from 'react'
import { useBrlRates } from '@/api/queries'
import type { Account } from '@/db'
import { useCollection } from '@/lib/useCollection'

/** Contas do workspace + cotações das moedas estrangeiras (só consultadas quando existe alguma conta nelas). */
export function useAccounts() {
  const { items: accounts, loading, error, repo } = useCollection<Account>('accounts')
  const hasForeign = accounts.some((a) => a.currency !== 'BRL' && !a.archived)
  const { rates, isError: ratesError, refetch: refetchRates } = useBrlRates(hasForeign)
  const byId = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts])
  return { accounts, byId, loading, error, repo, rates, ratesError, refetchRates, hasForeign }
}
