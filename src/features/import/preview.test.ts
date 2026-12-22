import { describe, expect, it } from 'vitest'
import type { Transaction } from '@/db'
import { buildPreview, importDocId, IMPORT_PREFIX, selectedByDefault, toTransactions, type PreviewOptions } from './preview'
import type { ImportRow } from './types'

const rows: ImportRow[] = [
  { date: '2026-12-03', amount: -45.9, description: 'IFOOD *RESTAURANTE' },
  { date: '2026-12-01', amount: -5, description: 'Café' },
  { date: '2026-12-01', amount: -5, description: 'Café' },
  { date: '2026-12-05', amount: 5000, description: 'SALARIO EMPRESA XYZ' },
]

const options = (extra: Partial<PreviewOptions> = {}): PreviewOptions => ({
  accountId: 'acc1',
  invert: false,
  transactions: [],
  rules: [],
  history: new Map(),
  valid: () => true,
  ...extra,
})

const tx = (t: Partial<Transaction> & Pick<Transaction, 'id' | 'amount' | 'date'>): Transaction => ({ type: 'expense', description: 'x', category: 'Outros', ...t })

describe('buildPreview', () => {
  it('ordena por data, define tipo pelo sinal e sugere categoria', () => {
    const preview = buildPreview(rows, options())
    expect(preview.map((r) => [r.date, r.description, r.type, r.amount, r.category])).toEqual([
      ['2026-12-01', 'Café', 'expense', 5, 'Alimentação'],
      ['2026-12-01', 'Café', 'expense', 5, 'Alimentação'],
      ['2026-12-03', 'IFOOD *RESTAURANTE', 'expense', 45.9, 'Alimentação'],
      ['2026-12-05', 'SALARIO EMPRESA XYZ', 'income', 5000, 'Salário'],
    ])
    expect(preview.every((r) => r.status === 'new' && selectedByDefault(r))).toBe(true)
  })

  it('ids estáveis: mesmo arquivo, mesmos ids; linhas idênticas ganham ids diferentes', () => {
    const a = buildPreview(rows, options())
    const b = buildPreview([...rows].reverse(), options())
    expect(new Set(a.map((r) => r.id)).size).toBe(4)
    expect(a.map((r) => r.id).sort()).toEqual(b.map((r) => r.id).sort())
    expect(a.every((r) => r.id.startsWith(IMPORT_PREFIX) && r.id.length === IMPORT_PREFIX.length + 16)).toBe(true)
  })

  it('inverter os sinais troca o tipo mas não os ids; outra conta gera outros ids', () => {
    const normal = buildPreview(rows, options())
    const inverted = buildPreview(rows, options({ invert: true }))
    expect(inverted.map((r) => r.id)).toEqual(normal.map((r) => r.id))
    expect(inverted.map((r) => r.type)).toEqual(['income', 'income', 'income', 'expense'])
    const other = buildPreview(rows, options({ accountId: 'acc2' }))
    expect(other.some((r) => normal.some((n) => n.id === r.id))).toBe(false)
  })

  it('usa o FITID do OFX no id (junto com data e valor, porque há bancos que repetem FITID)', () => {
    const ofx: ImportRow[] = [
      { date: '2026-12-01', amount: -10, description: 'A', fitId: '1' },
      { date: '2026-12-02', amount: -20, description: 'B', fitId: '1' },
    ]
    const preview = buildPreview(ofx, options())
    expect(preview[0]!.id).toBe(importDocId('acc1', 'fit|1|2026-12-01|-1000|0'))
    expect(preview[1]!.id).not.toBe(preview[0]!.id)
    // a descrição pode mudar entre exportações do mesmo lançamento: com FITID ela não entra no id
    expect(buildPreview([{ ...ofx[0]!, description: 'A (pendente)' }], options())[0]!.id).toBe(preview[0]!.id)
  })

  it('marca o que já foi importado', () => {
    const first = buildPreview(rows, options())
    const imported = first.slice(0, 2).map((r) => tx({ id: r.id, amount: r.amount, date: r.date, accountId: 'acc1' }))
    const again = buildPreview(rows, options({ transactions: imported }))
    expect(again.map((r) => r.status)).toEqual(['imported', 'imported', 'new', 'new'])
    expect(again.filter(selectedByDefault)).toHaveLength(2)
  })

  it('aponta possível duplicado feito à mão (mesmo valor e tipo, até 2 dias de diferença), uma vez por lançamento', () => {
    const manual = [
      tx({ id: 'm1', amount: 45.9, date: '2026-12-02', description: 'iFood almoço', accountId: 'acc1' }),
      tx({ id: 'm2', amount: 5, date: '2026-12-01', description: 'cafezinho' }), // sem conta também conta
      tx({ id: 'm3', amount: 5000, date: '2026-12-05', accountId: 'acc2', type: 'income' }), // outra conta: não
      tx({ id: 'm4', amount: 5000, date: '2026-12-09', type: 'income' }), // longe demais: não
    ]
    const preview = buildPreview(rows, options({ transactions: manual }))
    expect(preview.map((r) => r.status)).toEqual(['duplicate', 'new', 'duplicate', 'new'])
    expect(preview[0]!.similar).toEqual({ description: 'cafezinho', date: '2026-12-01' })
    expect(preview[2]!.similar).toEqual({ description: 'iFood almoço', date: '2026-12-02' })
    expect(preview.filter(selectedByDefault).map((r) => r.description)).toEqual(['Café', 'SALARIO EMPRESA XYZ'])
  })

  it('o mesmo extrato em outro formato (outro id): repetido só na mesma data, uma vez por lançamento', () => {
    // importado antes como OFX: um café no dia 1º e outro no dia 2 (que não está neste arquivo)
    const earlier = [
      tx({ id: `${IMPORT_PREFIX}ofx1`, amount: 5, date: '2026-12-01', accountId: 'acc1' }),
      tx({ id: `${IMPORT_PREFIX}ofx2`, amount: 45.9, date: '2026-12-02', accountId: 'acc1' }), // um dia antes: não
    ]
    expect(buildPreview(rows, options({ transactions: earlier })).map((r) => r.status)).toEqual(['duplicate', 'new', 'new', 'new'])
  })

  it('o que esta importação reconhece pelo id não vira "parecido" de outra linha', () => {
    const first = buildPreview(rows, options())
    const cafe = first.find((r) => r.description === 'Café')!
    const already = [tx({ id: cafe.id, amount: 5, date: '2026-12-01', accountId: 'acc1' })]
    expect(buildPreview(rows, options({ transactions: already })).map((r) => r.status)).toEqual(['imported', 'new', 'new', 'new'])
  })

  it('pagamento de fatura fica desmarcado', () => {
    const preview = buildPreview([{ date: '2026-12-10', amount: 1200, description: 'Pagamento recebido' }], options())
    expect(preview[0]).toMatchObject({ status: 'card-payment', type: 'income' })
    expect(selectedByDefault(preview[0]!)).toBe(false)
  })
})

describe('toTransactions', () => {
  it('monta os documentos com a conta e as tags quando existem', () => {
    const [row] = buildPreview([{ date: '2026-12-01', amount: -10, description: 'Mercado', tags: ['casa'] }], options())
    expect(toTransactions([row!], 'acc1')).toEqual([
      { id: row!.id, data: { type: 'expense', description: 'Mercado', amount: 10, category: 'Alimentação', date: '2026-12-01', accountId: 'acc1', tags: ['casa'] } },
    ])
    expect(toTransactions([{ ...row!, tags: undefined }], undefined)[0]!.data).toEqual({ type: 'expense', description: 'Mercado', amount: 10, category: 'Alimentação', date: '2026-12-01' })
  })
})
