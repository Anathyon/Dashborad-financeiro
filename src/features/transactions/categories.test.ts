import type { Category } from '@/db'
import { categoryOptions, categoryTaken, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './categories'

const cat = (p: Partial<Category> & Pick<Category, 'name'>): Category => ({ id: p.name, kind: 'expense', ...p })

describe('categoryOptions', () => {
  it('sem categorias próprias devolve as padrão, com "Outros" por último', () => {
    expect(categoryOptions('expense', [])).toEqual([...EXPENSE_CATEGORIES])
    expect(categoryOptions('income', [])).toEqual([...INCOME_CATEGORIES])
  })
  it('personalizadas ativas entram em ordem alfabética antes de "Outros"; as arquivadas e as do outro tipo ficam de fora', () => {
    const options = categoryOptions('expense', [
      cat({ name: 'Viagens' }), cat({ name: 'Ágil' }), cat({ name: 'Pets' }),
      cat({ name: 'Antiga', archived: true }), cat({ name: 'Bônus', kind: 'income' }),
    ])
    expect(options.slice(-4)).toEqual(['Ágil', 'Pets', 'Viagens', 'Outros'])
    expect(options.slice(0, 3)).toEqual(['Moradia', 'Alimentação', 'Transporte']) // as padrão continuam na frente
    expect(options).not.toContain('Antiga')
    expect(options).not.toContain('Bônus')
    expect(categoryOptions('income', [cat({ name: 'Bônus', kind: 'income' })])).toContain('Bônus')
  })
  it('a categoria do lançamento em edição continua disponível mesmo arquivada ou apagada', () => {
    expect(categoryOptions('expense', [cat({ name: 'Antiga', archived: true })], 'Antiga')).toContain('Antiga')
    expect(categoryOptions('expense', [], 'Apagada').at(-1)).toBe('Apagada')
    expect(categoryOptions('expense', [], 'Moradia').filter((c) => c === 'Moradia')).toHaveLength(1)
  })
})

describe('categoryTaken', () => {
  const custom = [cat({ name: 'Pets' }), cat({ name: 'Bônus', kind: 'income' })]
  it('ignora maiúsculas e acentos', () => {
    expect(categoryTaken('alimentacao', 'expense', custom)).toBe('built-in')
    expect(categoryTaken(' PETS ', 'expense', custom)).toBe('custom')
    expect(categoryTaken('bonus', 'income', custom)).toBe('custom')
  })
  it('o mesmo nome em outro tipo não conta como repetido', () => {
    expect(categoryTaken('Pets', 'income', custom)).toBeNull()
    expect(categoryTaken('Salário', 'expense', custom)).toBeNull()
    expect(categoryTaken('Viagens', 'expense', custom)).toBeNull()
  })
})
