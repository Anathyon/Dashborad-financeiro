import { useState } from 'react'
import { Button, Card, Field, inputClass } from '@/components/ui/primitives'
import type { Account, Transaction } from '@/db'
import type { Repo } from '@/lib/collection'
import { activeAccounts } from './balances'

/**
 * Lançamentos feitos antes de existirem contas (ou de uma conta apagada) não entram em nenhum saldo.
 * Esta ferramenta vincula todos de uma vez a uma conta escolhida.
 */
export function OrphanTransactionsCard({ accounts, transactions, repo }: { accounts: Account[]; transactions: Transaction[]; repo: Repo<Transaction> }) {
  const options = activeAccounts(accounts)
  const known = new Set(accounts.map((a) => a.id))
  const orphans = transactions.filter((t) => !t.accountId || !known.has(t.accountId))
  const [target, setTarget] = useState('')
  const chosen = options.some((a) => a.id === target) ? target : (options[0]?.id ?? '')
  if (options.length === 0 || orphans.length === 0) return null

  return (
    <Card title={`Lançamentos sem conta (${orphans.length})`}>
      <p className="mb-3 text-sm text-slate-600">Esses lançamentos contam nos totais do mês, mas não entram no saldo de nenhuma conta. Vincule-os a uma conta para os saldos refletirem o histórico.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48">
          <Field label="Vincular à conta">
            <select className={inputClass} value={chosen} onChange={(e) => setTarget(e.target.value)}>
              {options.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>
        <Button type="button" variant="ghost"
          onClick={() => {
            if (!confirm(`Vincular ${orphans.length} lançamento(s) à conta selecionada?`)) return
            void repo.bulk(orphans.map((t) => ({ id: t.id, data: { accountId: chosen } })))
          }}>
          Vincular {orphans.length} lançamento{orphans.length === 1 ? '' : 's'}
        </Button>
      </div>
    </Card>
  )
}
