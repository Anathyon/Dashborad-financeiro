import type { Recurring } from '@/db'
import { MAX_PER_RUN, nextOccurrence, nthOccurrence, occurrenceDates, occurrenceId, planGeneration } from './schedule'

const rule = (p: Partial<Recurring> = {}): Recurring => ({
  id: 'r1', type: 'expense', description: 'Aluguel', amount: 1500, category: 'Moradia', frequency: 'monthly', startDate: '2026-01-05', ...p,
})

describe('nthOccurrence', () => {
  it('mensal parte sempre da data inicial: o dia 31 não deriva depois de fevereiro', () => {
    const s = { frequency: 'monthly', startDate: '2026-01-31' } as const
    expect([0, 1, 2, 3].map((k) => nthOccurrence(s, k))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])
  })
  it('semanal soma 7 dias e anual respeita o ano bissexto', () => {
    expect(nthOccurrence({ frequency: 'weekly', startDate: '2026-12-30' }, 2)).toBe('2027-01-13')
    const s = { frequency: 'yearly', startDate: '2028-02-29' } as const
    expect([0, 1, 4].map((k) => nthOccurrence(s, k))).toEqual(['2028-02-29', '2029-02-28', '2032-02-29'])
  })
})

describe('occurrenceDates', () => {
  it('lista de (after, upTo]: exclui o início e inclui o limite', () => {
    const s = rule()
    expect(occurrenceDates(s, undefined, '2026-04-05')).toEqual(['2026-01-05', '2026-02-05', '2026-03-05', '2026-04-05'])
    expect(occurrenceDates(s, '2026-02-05', '2026-04-04')).toEqual(['2026-03-05'])
    expect(occurrenceDates(s, '2026-04-05', '2026-04-05')).toEqual([])
  })
  it('não gera antes da data inicial nem depois do fim', () => {
    expect(occurrenceDates(rule({ startDate: '2027-01-01' }), undefined, '2026-12-15')).toEqual([])
    expect(occurrenceDates(rule({ endDate: '2026-02-20' }), undefined, '2026-12-15')).toEqual(['2026-01-05', '2026-02-05'])
    expect(occurrenceDates(rule({ endDate: '2026-02-05' }), undefined, '2026-12-15')).toEqual(['2026-01-05', '2026-02-05']) // o fim é inclusive
  })
  it('limita quantas cria por vez, e a execução seguinte continua de onde parou', () => {
    const s = rule({ frequency: 'weekly', startDate: '2018-01-01' })
    const first = occurrenceDates(s, undefined, '2026-12-15')
    expect(first).toHaveLength(MAX_PER_RUN)
    const next = occurrenceDates(s, first.at(-1), '2026-12-15')
    expect(next[0]! > first.at(-1)!).toBe(true)
    expect(first.length + next.length).toBeGreaterThan(MAX_PER_RUN)
  })
})

describe('nextOccurrence', () => {
  it('a próxima a partir de hoje (inclusive), ou nenhuma se já terminou', () => {
    expect(nextOccurrence(rule(), '2026-03-05')).toBe('2026-03-05')
    expect(nextOccurrence(rule(), '2026-03-06')).toBe('2026-04-05')
    expect(nextOccurrence(rule({ endDate: '2026-03-31' }), '2026-04-01')).toBeUndefined()
    expect(nextOccurrence(rule({ startDate: '2027-01-10' }), '2026-12-15')).toBe('2027-01-10')
  })
})

describe('planGeneration', () => {
  it('cria os lançamentos com id determinístico e avança até a última data criada', () => {
    const plan = planGeneration([rule({ accountId: 'a1', tags: ['casa'] })], '2026-03-10')
    expect(plan.transactions.map((t) => t.id)).toEqual([occurrenceId('r1', '2026-01-05'), occurrenceId('r1', '2026-02-05'), occurrenceId('r1', '2026-03-05')])
    expect(plan.transactions[2]!.data).toEqual({
      type: 'expense', description: 'Aluguel', amount: 1500, category: 'Moradia', date: '2026-03-05', accountId: 'a1', tags: ['casa'], recurringId: 'r1',
    })
    expect(plan.advances).toEqual([{ id: 'r1', generatedThrough: '2026-03-05' }])
  })
  it('rodar de novo não cria nada: o que o usuário apagou não volta', () => {
    expect(planGeneration([rule({ generatedThrough: '2026-03-05' })], '2026-03-10')).toEqual({ transactions: [], advances: [] })
    expect(planGeneration([rule({ generatedThrough: '2026-03-05' })], '2026-04-05').transactions.map((t) => t.data.date)).toEqual(['2026-04-05'])
  })
  it('pausadas e ainda não iniciadas não geram nada', () => {
    expect(planGeneration([rule({ paused: true }), rule({ id: 'r2', startDate: '2027-01-01' })], '2026-12-15').advances).toEqual([])
  })
})
