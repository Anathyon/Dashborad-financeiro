import { describeTransaction, planInstallments } from './installments'

describe('planInstallments', () => {
  it('divide em centavos exatos e fecha o total (as primeiras absorvem o resto)', () => {
    const plan = planInstallments(100, '2026-12-15', 3, 'g1')
    expect(plan.map((p) => p.amount)).toEqual([33.34, 33.33, 33.33])
    expect(Math.round(plan.reduce((s, p) => s + p.amount * 100, 0))).toBe(10_000)
  })
  it('uma parcela por mês, sem estourar o fim do mês', () => {
    expect(planInstallments(300, '2026-01-31', 4, 'g').map((p) => p.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])
  })
  it('numera as parcelas e guarda o grupo', () => {
    expect(planInstallments(90, '2026-12-01', 3, 'abc').map((p) => p.installment)).toEqual([
      { group: 'abc', index: 1, total: 3 }, { group: 'abc', index: 2, total: 3 }, { group: 'abc', index: 3, total: 3 },
    ])
  })
})

describe('describeTransaction', () => {
  it('acrescenta o número da parcela só nas compras parceladas', () => {
    expect(describeTransaction({ description: 'Notebook', installment: { group: 'g', index: 2, total: 6 } })).toBe('Notebook (2/6)')
    expect(describeTransaction({ description: 'Mercado' })).toBe('Mercado')
  })
})
