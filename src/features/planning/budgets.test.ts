import type { Budget, Transaction } from '@/db'
import { budgetLevel, budgetRows, budgetTotals, unbudgeted } from './budgets'

const budget = (category: string, limit: number, id = category): Budget => ({ id, category, limit })
const exp = (category: string, amount: number, type: Transaction['type'] = 'expense') => ({ type, category, amount })

describe('budgetLevel', () => {
  it('ok até 79,99%, atenção de 80% a 100% (no limite) e estourado acima disso', () => {
    expect(budgetLevel(0)).toBe('ok')
    expect(budgetLevel(0.7999)).toBe('ok')
    expect(budgetLevel(0.8)).toBe('warning')
    expect(budgetLevel(0.9999)).toBe('warning')
    expect(budgetLevel(1)).toBe('warning')
    expect(budgetLevel(1.0001)).toBe('over')
    expect(budgetLevel(3)).toBe('over')
  })
})

describe('budgetRows', () => {
  it('soma só despesas da categoria, em centavos exatos, e ordena pelo mais consumido', () => {
    const rows = budgetRows(
      [budget('Lazer', 300), budget('Alimentação', 1000), budget('Moradia', 2000)],
      [exp('Alimentação', 400.1), exp('Alimentação', 400.2), exp('Lazer', 90), exp('Lazer', 5000, 'income'), exp('Transporte', 70)],
    )
    expect(rows.map((r) => r.budget.category)).toEqual(['Alimentação', 'Lazer', 'Moradia'])
    expect(rows[0]).toMatchObject({ spent: 800.3, remaining: 199.7, level: 'warning' })
    expect(rows[0]!.ratio).toBeCloseTo(0.8003, 4)
    expect(rows[1]).toMatchObject({ spent: 90, remaining: 210, level: 'ok' })
    expect(rows[2]).toMatchObject({ spent: 0, level: 'ok' })
  })
  it('estourar deixa o restante negativo', () => {
    const [row] = budgetRows([budget('Lazer', 100)], [exp('Lazer', 130.5)])
    expect(row).toMatchObject({ spent: 130.5, remaining: -30.5, level: 'over' })
  })
  it('duas definições para a mesma categoria: vale a primeira (a mais antiga)', () => {
    const rows = budgetRows([budget('Lazer', 100, 'a'), budget('Lazer', 999, 'b')], [])
    expect(rows).toHaveLength(1)
    expect(rows[0]!.budget.id).toBe('a')
  })
})

describe('unbudgeted / budgetTotals', () => {
  it('lista o que foi gasto sem orçamento, do maior para o menor', () => {
    expect(unbudgeted([budget('Lazer', 100)], [exp('Lazer', 5), exp('Saúde', 40), exp('Transporte', 70), exp('Saúde', 10)])).toEqual([
      { category: 'Transporte', spent: 70 }, { category: 'Saúde', spent: 50 },
    ])
  })
  it('soma limites e gastos só das categorias orçadas', () => {
    const rows = budgetRows([budget('Lazer', 100), budget('Moradia', 1500)], [exp('Lazer', 30), exp('Moradia', 1400), exp('Outros', 999)])
    expect(budgetTotals(rows)).toEqual({ limit: 1600, spent: 1430 })
  })
})
