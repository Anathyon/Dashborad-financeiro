import { describe, expect, it } from 'vitest'
import { firstName, greetingAt, monthMessage } from './hero'

describe('destaque do painel', () => {
  it('cumprimenta conforme a hora do dia', () => {
    expect(greetingAt(4)).toBe('Boa noite')
    expect(greetingAt(5)).toBe('Bom dia')
    expect(greetingAt(11)).toBe('Bom dia')
    expect(greetingAt(12)).toBe('Boa tarde')
    expect(greetingAt(17)).toBe('Boa tarde')
    expect(greetingAt(18)).toBe('Boa noite')
  })

  it('usa só o primeiro nome', () => {
    expect(firstName('  Maria   da Silva ')).toBe('Maria')
    expect(firstName('')).toBeUndefined()
    expect(firstName(null)).toBeUndefined()
  })

  it('resume o mês em uma frase', () => {
    const empty = { income: 0, expense: 0, balance: 0, savingsRate: 0 }
    expect(monthMessage(empty, false)).toMatch(/^Nenhum lançamento/)
    expect(monthMessage({ income: 5000, expense: 4000, balance: 1000, savingsRate: 20 }, true)).toBe('Neste mês você guardou 20% do que recebeu.')
    expect(monthMessage({ income: 1000, expense: 1500, balance: -500, savingsRate: -50 }, true)).toMatch(/despesas passaram das receitas/)
    expect(monthMessage(empty, true)).toBe('Veja abaixo o resumo do mês e do mercado.')
  })
})

describe('primeiros passos', () => {
  it('conta os passos feitos', async () => {
    const { doneCount, STEPS } = await import('./firstSteps')
    expect(STEPS).toHaveLength(4)
    expect(doneCount({ transactions: true, accounts: false, planning: true, investing: false })).toBe(2)
  })

  it('ocultar vale só para o usuário que ocultou', async () => {
    const { hide, isHidden } = await import('./firstSteps')
    localStorage.clear()
    hide('ana')
    expect(isHidden('ana')).toBe(true)
    expect(isHidden('beto')).toBe(false)
    // a exclusão da conta apaga as chaves findash:*:<uid>; esta segue o padrão
    expect(Object.keys(localStorage)).toEqual(['findash:onboarding:hidden:ana'])
  })
})
