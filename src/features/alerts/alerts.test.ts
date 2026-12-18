import type { Account, Budget, Investment, Recurring, Transaction, Transfer } from '@/db'
import { buildLedger } from '@/features/investments/positions'
import { budgetRows } from '@/features/planning/budgets'
import { budgetAlerts, darfAlerts, invoiceAlerts, maturityAlerts, priceAlerts, recurringAlerts, relativeDay, sortAlerts, type Alert } from './alerts'
import { reminderContent } from './reminders'

const nb = (s: string) => s.replace(/(R\$|US\$) /g, '$1 ')
const tx = (p: Partial<Transaction>): Transaction => ({ id: Math.random().toString(36), type: 'expense', description: 'x', amount: 10, category: 'Outros', date: '2026-12-01', ...p })
const account = (p: Partial<Account> & { id: string }): Account => ({ name: p.id, kind: 'checking', currency: 'BRL', initialBalance: 0, ...p })
const transfer = (p: Partial<Transfer> & Pick<Transfer, 'fromAccountId' | 'toAccountId' | 'amount'>): Transfer => ({ id: Math.random().toString(36), date: '2026-12-01', ...p })
const rule = (p: Partial<Recurring>): Recurring => ({ id: 'r1', type: 'expense', description: 'Aluguel', amount: 1800, category: 'Moradia', frequency: 'monthly', startDate: '2026-01-18', ...p })
const op = (p: Partial<Investment>): Investment => ({ id: Math.random().toString(36), ticker: 'PETR4', assetClass: 'stock', quantity: 10, averagePrice: 10, purchaseDate: '2026-01-05', ...p })

describe('relativeDay', () => {
  it('fala como gente', () => {
    expect(relativeDay('2026-12-16', '2026-12-16')).toBe('hoje')
    expect(relativeDay('2026-12-17', '2026-12-16')).toBe('amanhã')
    expect(relativeDay('2026-12-15', '2026-12-16')).toBe('ontem')
    expect(relativeDay('2026-12-20', '2026-12-16')).toBe('em 4 dias')
    expect(relativeDay('2026-12-10', '2026-12-16')).toBe('há 6 dias')
  })
})

describe('budgetAlerts', () => {
  const budgets: Budget[] = [
    { id: 'b1', category: 'Moradia', limit: 1000 },
    { id: 'b2', category: 'Lazer', limit: 500 },
    { id: 'b3', category: 'Saúde', limit: 1000 },
  ]
  const rows = budgetRows(budgets, [tx({ category: 'Moradia', amount: 1200 }), tx({ category: 'Lazer', amount: 420 }), tx({ category: 'Saúde', amount: 100 })])

  it('a partir de 80% avisa; passou do limite é urgente; abaixo disso não aparece', () => {
    const alerts = budgetAlerts(rows, '2026-12')
    expect(alerts.map((a) => [a.id, a.level])).toEqual([['budget:2026-12:Moradia', 'critical'], ['budget:2026-12:Lazer', 'warning']])
    expect(alerts[0]).toMatchObject({ title: 'Orçamento de Moradia estourado', detail: nb('R$ 1.200,00 de R$ 1.000,00 no mês (R$ 200,00 acima)'), to: '/planejamento' })
    expect(alerts[1]).toMatchObject({ title: 'Orçamento de Lazer em 84%', detail: nb('R$ 420,00 de R$ 500,00 no mês (restam R$ 80,00)') })
  })
})

describe('invoiceAlerts', () => {
  // fecha dia 10, vence dia 17: a fatura de dezembro fechou em 10/12 e vence em 17/12
  const card = account({ id: 'nu', name: 'Nubank', kind: 'credit-card', closingDay: 10, dueDay: 17 })
  const purchases = [tx({ accountId: 'nu', amount: 300, date: '2026-11-20' })]

  it('fatura fechada e não paga vencendo na semana', () => {
    const [a, ...rest] = invoiceAlerts([card], purchases, [], '2026-12-15')
    expect(rest).toEqual([])
    expect(a).toMatchObject({ id: 'invoice:nu:2026-12', level: 'warning', title: 'Fatura do Nubank vence em 2 dias', detail: nb('R$ 300,00 a pagar · vencimento 17/12/2026'), date: '2026-12-17', to: '/contas' })
  })

  it('vencida vira urgente; longe do vencimento, paga ou ainda aberta não avisa', () => {
    expect(invoiceAlerts([card], purchases, [], '2026-12-19')[0]).toMatchObject({ level: 'critical', title: 'Fatura do Nubank vencida' })
    expect(invoiceAlerts([card], purchases, [], '2026-12-09')).toEqual([]) // ainda aberta (fecha dia 10)
    expect(invoiceAlerts([card], purchases, [transfer({ fromAccountId: 'cc', toAccountId: 'nu', amount: 300 })], '2026-12-15')).toEqual([])
    expect(invoiceAlerts([{ ...card, archived: true }], purchases, [], '2026-12-15')).toEqual([])
  })

  it('a janela é de 7 dias', () => {
    expect(invoiceAlerts([card], purchases, [], '2026-12-10')).toEqual([]) // dia do fechamento: fatura ainda aberta
    expect(invoiceAlerts([card], purchases, [], '2026-12-11')).toHaveLength(1) // fechada, vence em 6 dias
    const later = account({ ...card, id: 'c2', name: 'C6', closingDay: 1, dueDay: 28 }) // fechou dia 1, vence dia 28
    expect(invoiceAlerts([later], [tx({ accountId: 'c2', amount: 50, date: '2026-11-20' })], [], '2026-12-16')).toEqual([]) // 12 dias: fora
  })

  it('cartão em dólar mostra o valor na moeda dele', () => {
    const usd = { ...card, currency: 'USD' as const }
    expect(invoiceAlerts([usd], purchases, [], '2026-12-15')[0]!.detail).toBe(nb('US$ 300,00 a pagar · vencimento 17/12/2026'))
  })
})

describe('recurringAlerts', () => {
  const brl = () => 'BRL' as const

  it('despesa recorrente que cai nos próximos 3 dias (a de hoje já foi lançada)', () => {
    const alerts = recurringAlerts([rule({})], brl, '2026-12-16')
    expect(alerts).toEqual([expect.objectContaining({ id: 'recurring:r1:2026-12-18', level: 'info', title: 'Aluguel em 2 dias', detail: nb('R$ 1.800,00 · 18/12/2026'), to: '/recorrentes' })])
    expect(recurringAlerts([rule({})], brl, '2026-12-18')).toEqual([]) // hoje: já criada pelo gerador
    expect(recurringAlerts([rule({})], brl, '2026-12-10')).toEqual([]) // longe ainda
  })

  it('ignora receitas, pausadas e encerradas', () => {
    expect(recurringAlerts([rule({ type: 'income' })], brl, '2026-12-16')).toEqual([])
    expect(recurringAlerts([rule({ paused: true })], brl, '2026-12-16')).toEqual([])
    expect(recurringAlerts([rule({ endDate: '2026-12-01' })], brl, '2026-12-16')).toEqual([])
  })
})

describe('maturityAlerts', () => {
  const cdb = (maturityDate: string) => op({ ticker: 'CDB BANCO X', assetClass: 'fixed-income', quantity: 1, averagePrice: 1000, indexer: 'cdi', rate: 110, maturityDate })

  it('vencendo em até 30 dias é lembrete; vencido e ainda na carteira pede o resgate', () => {
    expect(maturityAlerts(buildLedger([cdb('2027-01-10')]).positions, '2026-12-16')).toEqual([
      expect.objectContaining({ level: 'info', title: 'CDB BANCO X vence em 25 dias', date: '2027-01-10', to: '/investimentos' }),
    ])
    expect(maturityAlerts(buildLedger([cdb('2026-12-01')]).positions, '2026-12-16')[0]).toMatchObject({ level: 'warning', title: 'CDB BANCO X venceu em 01/12/2026' })
    expect(maturityAlerts(buildLedger([cdb('2027-03-01')]).positions, '2026-12-16')).toEqual([])
  })

  it('resgatado (vendido) não avisa mais', () => {
    const ops = [cdb('2026-12-01'), op({ ticker: 'CDB BANCO X', assetClass: 'fixed-income', kind: 'sell', quantity: 1, averagePrice: 1100, purchaseDate: '2026-12-01' })]
    expect(maturityAlerts(buildLedger(ops).positions, '2026-12-16')).toEqual([])
  })
})

describe('darfAlerts', () => {
  // venda de R$ 30 mil em novembro com lucro de R$ 5 mil: 15% = R$ 750, DARF vence no último dia útil de dezembro
  const ops = [op({ quantity: 1000, averagePrice: 25, purchaseDate: '2026-01-05' }), op({ kind: 'sell', quantity: 1000, averagePrice: 30, purchaseDate: '2026-11-10' })]

  it('DARF a vencer nos próximos 15 dias', () => {
    const alerts = darfAlerts(buildLedger(ops).sales, '2026-12-16')
    expect(alerts).toEqual([expect.objectContaining({ id: 'darf:2026-11:6015', level: 'warning', title: 'DARF 6015 vence em 15 dias', date: '2026-12-31', to: '/investimentos?aba=ir' })])
    expect(alerts[0]!.detail).toBe(nb('R$ 750,00 (estimativa) sobre as vendas de 11/2026 · vencimento 31/12/2026'))
  })

  it('fora da janela ou já vencido não aparece', () => {
    expect(darfAlerts(buildLedger(ops).sales, '2026-12-01')).toEqual([])
    expect(darfAlerts(buildLedger(ops).sales, '2027-01-02')).toEqual([])
  })
})

describe('sortAlerts e lembrete', () => {
  const a = (p: Partial<Alert>): Alert => ({ id: Math.random().toString(36), kind: 'budget', level: 'info', title: 't', detail: '', to: '/', ...p })

  it('urgentes primeiro; no mesmo nível, o que vence antes', () => {
    const sorted = sortAlerts([a({ title: 'info' }), a({ level: 'warning', title: 'w2', date: '2026-12-20' }), a({ level: 'critical', title: 'c' }), a({ level: 'warning', title: 'w1', date: '2026-12-18' })])
    expect(sorted.map((x) => x.title)).toEqual(['c', 'w1', 'w2', 'info'])
  })

  it('o lembrete resume até três alertas', () => {
    expect(reminderContent([a({ title: 'Um' })])).toEqual({ title: 'FinDash: 1 alerta', body: '• Um' })
    const many = reminderContent(['A', 'B', 'C', 'D', 'E'].map((title) => a({ title })))
    expect(many).toEqual({ title: 'FinDash: 5 alertas', body: '• A\n• B\n• C\n+ 2 no app' })
  })
})

describe('priceAlerts', () => {
  const items = [
    { id: 'PETR4', target: 30, direction: 'below' as const },
    { id: 'ITUB4', target: 40, direction: 'above' as const },
    { id: 'WEGE3', target: 50, direction: 'above' as const },
    { id: 'VALE3' }, // favorito sem alvo
    { id: 'HGLG11', target: 150, direction: 'below' as const }, // sem cotação
  ]
  const prices = new Map([['PETR4', 29.5], ['ITUB4', 40], ['WEGE3', 49.99], ['VALE3', 1]])

  it('avisa quem cruzou o alvo (inclusive no valor exato) e ignora quem não tem alvo ou cotação', () => {
    const alerts = priceAlerts(items, prices)
    expect(alerts.map((a) => [a.id, a.title, a.to])).toEqual([
      ['price:PETR4:below:30', 'PETR4 caiu abaixo de R$\u00a030,00', '/ativos/PETR4'],
      ['price:ITUB4:above:40', 'ITUB4 subiu acima de R$\u00a040,00', '/ativos/ITUB4'],
    ])
    expect(alerts[0]).toMatchObject({ kind: 'price', level: 'warning', detail: 'Cotação de R$\u00a029,50 · seu preço-alvo foi atingido' })
  })

  it('o id muda com o alvo: dispensar um aviso não esconde o próximo alvo', () => {
    const [a] = priceAlerts([{ id: 'PETR4', target: 30, direction: 'below' }], prices)
    const [b] = priceAlerts([{ id: 'PETR4', target: 31, direction: 'below' }], prices)
    expect(a!.id).not.toBe(b!.id)
  })
})
