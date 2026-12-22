import { Archive, ArchiveRestore, CreditCard, FileUp, Pencil, PiggyBank, Trash2, Wallet, Landmark } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card } from '@/components/ui/primitives'
import { ACCOUNT_KIND_LABELS, type Account, type AccountKind } from '@/db'
import { cn } from '@/lib/cn'
import { brDate } from '@/lib/dates'
import { formatMoney, toBrl, type Currency } from '@/lib/money'
import { amountDue, type buildInvoices } from './invoices'

const icon = 'rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600'
const KIND_ICON: Record<AccountKind, ReactNode> = {
  checking: <Landmark size={18} aria-hidden />,
  savings: <PiggyBank size={18} aria-hidden />,
  cash: <Wallet size={18} aria-hidden />,
  'credit-card': <CreditCard size={18} aria-hidden />,
  other: <Wallet size={18} aria-hidden />,
}

export function AccountList({ accounts, balances, cards, rates, loading, onEdit, onPay, onToggleArchive, onDelete }: {
  accounts: Account[]
  balances: Map<string, number>
  cards: Map<string, ReturnType<typeof buildInvoices>>
  rates: Partial<Record<Currency, number>>
  loading: boolean
  onEdit: (a: Account) => void
  onPay: (card: Account) => void
  onToggleArchive: (a: Account) => void
  onDelete: (a: Account) => void
}) {
  if (loading) return <Card title="Suas contas"><p className="text-sm text-slate-500">Carregando…</p></Card>
  if (accounts.length === 0) {
    return <Card title="Suas contas"><p className="text-sm text-slate-500">Nenhuma conta cadastrada. Crie a primeira acima para acompanhar saldos e faturas.</p></Card>
  }
  const sorted = [...accounts].sort((a, b) => Number(!!a.archived) - Number(!!b.archived) || a.name.localeCompare(b.name, 'pt-BR'))

  return (
    <Card title="Suas contas">
      <ul className="divide-y divide-slate-100">
        {sorted.map((a) => {
          const balance = balances.get(a.id) ?? 0
          const inBrl = a.currency !== 'BRL' ? toBrl(balance, a.currency, rates) : undefined
          const invoices = cards.get(a.id)
          const open = invoices?.invoices.find((i) => i.status === 'open')
          const due = invoices ? amountDue(invoices) : 0
          return (
            <li key={a.id} className={cn('flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between', a.archived && 'bg-slate-50')}>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-medium">
                  <span className="text-slate-500">{KIND_ICON[a.kind]}</span>
                  <span className="break-words">{a.name}</span>
                  {a.currency !== 'BRL' && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{a.currency}</span>}
                  {a.archived && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">arquivada</span>}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">{ACCOUNT_KIND_LABELS[a.kind]}</p>
                {a.kind === 'credit-card' && invoices && (
                  <dl className="mt-2 space-y-0.5 text-xs text-slate-600">
                    {open && <div>Fatura aberta: <span className="font-medium tabular-nums">{formatMoney(open.total, a.currency)}</span> · fecha em {brDate(open.closing)} · vence em {brDate(open.due)}</div>}
                    <div>Faturas fechadas a pagar: <span className={cn('font-medium tabular-nums', due > 0 && 'text-red-700')}>{formatMoney(due, a.currency)}</span></div>
                    {a.creditLimit !== undefined && <div>Limite disponível: <span className="font-medium tabular-nums">{formatMoney(a.creditLimit + balance, a.currency)}</span> de {formatMoney(a.creditLimit, a.currency)}</div>}
                  </dl>
                )}
              </div>
              <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
                <div className="text-right">
                  <p className={cn('font-semibold tabular-nums', balance < 0 && 'text-red-600')} role="group" aria-label={`Saldo de ${a.name}`}>{formatMoney(balance, a.currency)}</p>
                  {inBrl !== undefined && <p className="text-xs text-slate-500 tabular-nums">{Number.isNaN(inBrl) ? 'sem cotação' : `≈ ${formatMoney(inBrl)}`}</p>}
                </div>
                <div className="flex items-center">
                  {a.kind === 'credit-card' && due > 0 && !a.archived && (
                    <Button type="button" variant="ghost" className="mr-1 px-3 py-1.5 text-xs" onClick={() => onPay(a)}>Pagar fatura</Button>
                  )}
                  {!a.archived && (
                    <Link to={`/importar?conta=${encodeURIComponent(a.id)}`} aria-label={`Importar extrato da conta ${a.name}`} title="Importar extrato" className={icon}>
                      <FileUp size={16} aria-hidden />
                    </Link>
                  )}
                  <button type="button" aria-label={`Editar conta ${a.name}`} onClick={() => onEdit(a)} className={icon}><Pencil size={16} aria-hidden /></button>
                  <button type="button" aria-label={`${a.archived ? 'Reativar' : 'Arquivar'} conta ${a.name}`} onClick={() => onToggleArchive(a)} className={icon}>
                    {a.archived ? <ArchiveRestore size={16} aria-hidden /> : <Archive size={16} aria-hidden />}
                  </button>
                  <button type="button" aria-label={`Excluir conta ${a.name}`} onClick={() => onDelete(a)} className={cn(icon, 'hover:bg-red-50 hover:text-red-600')}><Trash2 size={16} aria-hidden /></button>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
