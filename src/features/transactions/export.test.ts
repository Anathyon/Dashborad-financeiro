import type { Account, Transaction } from '@/db'
import { transactionsToCsv } from './export'

const tx = (p: Partial<Transaction>): Transaction => ({ id: '1', type: 'expense', description: 'x', amount: 1, category: 'Outros', date: '2026-12-01', ...p })

describe('transactionsToCsv', () => {
  it('cabeçalho, datas brasileiras em ordem crescente e despesas negativas', () => {
    const csv = transactionsToCsv([
      tx({ date: '2026-12-10', type: 'income', description: 'Salário', category: 'Salário', amount: 5000 }),
      tx({ date: '2026-12-02', description: 'Aluguel', category: 'Moradia', amount: 1500.5 }),
    ])
    expect(csv).toBe(
      '﻿Data;Tipo;Categoria;Descrição;Valor;Moeda;Conta;Tags\r\n' +
      '02/12/2026;Despesa;Moradia;Aluguel;-1500,5;BRL;;\r\n' +
      '10/12/2026;Receita;Salário;Salário;5000;BRL;;\r\n',
    )
  })
  it('traz a moeda e o nome da conta do lançamento', () => {
    const account: Account = { id: 'a1', name: 'Wise USD', kind: 'checking', currency: 'USD', initialBalance: 0 }
    const csv = transactionsToCsv([tx({ accountId: 'a1', amount: 10 }), tx({ amount: 3 })], (t) => (t.accountId === 'a1' ? account : undefined))
    expect(csv).toContain(';Outros;x;-10;USD;Wise USD;\r\n')
    expect(csv).toContain(';Outros;x;-3;BRL;;\r\n')
  })
  it('traz as tags separadas por vírgula (o separador do CSV é ";", então não precisa de aspas)', () => {
    const csv = transactionsToCsv([tx({ tags: ['viagem', 'reembolsável'] }), tx({ tags: ['casa'] })])
    expect(csv).toContain('-1;BRL;;viagem, reembolsável\r\n')
    expect(csv).toContain('-1;BRL;;casa\r\n')
  })
  it('parcelas saem com o número na descrição', () => {
    const csv = transactionsToCsv([tx({ description: 'Notebook', installment: { group: 'g', index: 2, total: 6 } })])
    expect(csv).toContain(';Outros;Notebook (2/6);-1;')
  })
  it('descrição que começa como fórmula é neutralizada e ; é protegido', () => {
    const csv = transactionsToCsv([tx({ description: '=HYPERLINK("http://x")', category: 'a;b' })])
    expect(csv).toContain(`'=HYPERLINK`)
    expect(csv).toContain('"a;b"')
  })
  it('sem transações → só o cabeçalho', () => {
    expect(transactionsToCsv([])).toBe('﻿Data;Tipo;Categoria;Descrição;Valor;Moeda;Conta;Tags\r\n')
  })
})
