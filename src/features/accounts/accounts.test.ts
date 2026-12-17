import type { Account, Transaction, Transfer } from '@/db'
import { accountBalances, activeAccounts, netWorth } from './balances'
import { amountDue, buildInvoices, invoiceDates, invoiceKeyFor } from './invoices'

const account = (p: Partial<Account> & { id: string }): Account => ({ name: p.id, kind: 'checking', currency: 'BRL', initialBalance: 0, ...p })
const tx = (p: Partial<Transaction>): Transaction => ({ id: Math.random().toString(36), type: 'expense', description: 'x', amount: 10, category: 'Outros', date: '2026-12-01', ...p })
const transfer = (p: Partial<Transfer> & Pick<Transfer, 'fromAccountId' | 'toAccountId' | 'amount'>): Transfer => ({ id: Math.random().toString(36), date: '2026-12-01', ...p })

describe('accountBalances', () => {
  it('saldo inicial + receitas − despesas + transferências', () => {
    const accounts = [account({ id: 'cc', initialBalance: 1000 }), account({ id: 'poup', initialBalance: 0 })]
    const balances = accountBalances(
      accounts,
      [tx({ accountId: 'cc', type: 'income', amount: 500 }), tx({ accountId: 'cc', amount: 120.5 }), tx({ amount: 999 /* sem conta */ })],
      [transfer({ fromAccountId: 'cc', toAccountId: 'poup', amount: 300 })],
    )
    expect(balances.get('cc')).toBe(1079.5)
    expect(balances.get('poup')).toBe(300)
  })
  it('soma em centavos exatos', () => {
    const balances = accountBalances([account({ id: 'a' })], [tx({ accountId: 'a', type: 'income', amount: 0.1 }), tx({ accountId: 'a', type: 'income', amount: 0.2 })], [])
    expect(balances.get('a')).toBe(0.3)
  })
  it('transferência entre moedas usa o valor creditado no destino', () => {
    const accounts = [account({ id: 'brl', initialBalance: 1000 }), account({ id: 'usd', currency: 'USD' })]
    const balances = accountBalances(accounts, [], [transfer({ fromAccountId: 'brl', toAccountId: 'usd', amount: 550, toAmount: 100 })])
    expect(balances.get('brl')).toBe(450)
    expect(balances.get('usd')).toBe(100)
  })
  it('ignora lançamentos de contas que não existem mais', () => {
    expect(accountBalances([account({ id: 'a' })], [tx({ accountId: 'apagada' })], []).get('a')).toBe(0)
  })
})

describe('netWorth', () => {
  it('converte contas em moeda estrangeira e separa dívidas', () => {
    const accounts = [
      account({ id: 'cc' }),
      account({ id: 'usd', currency: 'USD' }),
      account({ id: 'cartao', kind: 'credit-card' }),
      account({ id: 'velha', archived: true }),
    ]
    const balances = new Map([['cc', 1000], ['usd', 100], ['cartao', -250.5], ['velha', 999]])
    expect(netWorth(accounts, balances, { USD: 5.5 })).toEqual({ assets: 1550, debts: 250.5, total: 1299.5, incomplete: false })
  })
  it('sem cotação a conta fica de fora e o total é marcado como incompleto', () => {
    const r = netWorth([account({ id: 'eur', currency: 'EUR' })], new Map([['eur', 10]]), {})
    expect(r).toMatchObject({ total: 0, incomplete: true })
  })
  it('activeAccounts esconde as arquivadas', () => {
    expect(activeAccounts([account({ id: 'a' }), account({ id: 'b', archived: true })]).map((a) => a.id)).toEqual(['a'])
  })
})

describe('faturas de cartão', () => {
  it('a compra até o dia de fechamento (inclusive) cai na fatura do mês; depois, na do seguinte', () => {
    expect(invoiceKeyFor('2026-12-05', 10)).toBe('2026-12')
    expect(invoiceKeyFor('2026-12-10', 10)).toBe('2026-12')
    expect(invoiceKeyFor('2026-12-11', 10)).toBe('2027-01')
    expect(invoiceKeyFor('2026-02-28', 31)).toBe('2026-02') // dia 31 em fevereiro = último dia
  })
  it('datas: vencimento depois do fechamento fica no mesmo mês; antes, no seguinte', () => {
    expect(invoiceDates('2026-12', 10, 17)).toEqual({ start: '2026-11-11', closing: '2026-12-10', due: '2026-12-17' })
    expect(invoiceDates('2026-12', 25, 5)).toEqual({ start: '2026-11-26', closing: '2026-12-25', due: '2027-01-05' })
    expect(invoiceDates('2027-01', 20, 28).start).toBe('2026-12-21')
    expect(invoiceDates('2026-03', 31, 10).start).toBe('2026-03-01') // fechou em 28/02
  })

  const card = account({ id: 'nu', kind: 'credit-card', closingDay: 10, dueDay: 17, creditLimit: 5000 })

  it('agrupa compras por fatura, desconta estornos e marca o status pela data de hoje', () => {
    const txs = [
      tx({ accountId: 'nu', amount: 100, date: '2026-11-20' }), // fatura 2026-12
      tx({ accountId: 'nu', amount: 50.5, date: '2026-12-09' }), // fatura 2026-12
      tx({ accountId: 'nu', type: 'income', amount: 20, date: '2026-12-10' }), // estorno, fatura 2026-12
      tx({ accountId: 'nu', amount: 300, date: '2026-12-12' }), // fatura 2027-01
      tx({ accountId: 'outra', amount: 999, date: '2026-12-12' }),
    ]
    const { invoices } = buildInvoices(card, txs, [], '2026-12-15')
    expect(invoices.map((i) => [i.key, i.total, i.status])).toEqual([['2026-12', 130.5, 'closed'], ['2027-01', 300, 'open']])
    expect(invoices[0]).toMatchObject({ closing: '2026-12-10', due: '2026-12-17', remaining: 130.5, paid: 0 })
  })
  it('pagamentos quitam a dívida anterior e depois as faturas, da mais antiga para a mais nova', () => {
    const withDebt = { ...card, initialBalance: -200 }
    const txs = [tx({ accountId: 'nu', amount: 100, date: '2026-11-20' }), tx({ accountId: 'nu', amount: 300, date: '2026-12-12' })]
    const pay = [transfer({ fromAccountId: 'cc', toAccountId: 'nu', amount: 250 })]
    const result = buildInvoices(withDebt, txs, pay, '2026-12-15')
    expect(result.previousDebt).toBe(0) // 200 de dívida anterior quitados
    expect(result.invoices.map((i) => [i.key, i.paid, i.remaining, i.status])).toEqual([['2026-12', 50, 50, 'closed'], ['2027-01', 0, 300, 'open']])
    expect(amountDue(result)).toBe(50)
  })
  it('fatura quitada fica "paid" e a aberta de hoje existe mesmo sem compras', () => {
    const txs = [tx({ accountId: 'nu', amount: 100, date: '2026-11-20' })]
    const { invoices } = buildInvoices(card, txs, [transfer({ fromAccountId: 'cc', toAccountId: 'nu', amount: 100 })], '2026-12-15')
    expect(invoices.map((i) => [i.key, i.status])).toEqual([['2026-12', 'paid'], ['2027-01', 'open']])
    expect(invoices[1]!.total).toBe(0)
    expect(amountDue({ invoices, previousDebt: 0 })).toBe(0)
  })
  it('conta que não é cartão (ou cartão sem dias) não tem faturas', () => {
    expect(buildInvoices(account({ id: 'cc' }), [], []).invoices).toEqual([])
    expect(buildInvoices(account({ id: 'x', kind: 'credit-card' }), [], []).invoices).toEqual([])
  })
})
