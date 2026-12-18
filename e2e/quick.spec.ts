import { expect, test } from '@playwright/test'
import { addTransaction, card, mockExternalApis, openPage, signUp } from './helpers'
import { mockMarket } from './market-fixtures'

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  await mockMarket(page)
  await signUp(page)
})

test('busca rápida (Ctrl + K): páginas pelo nome e ativos pelo código', async ({ page }) => {
  await page.keyboard.press('Control+k')
  const search = page.getByRole('combobox', { name: 'Buscar páginas, ações e ativos' })
  await expect(search).toBeFocused()
  await search.fill('relat')
  await expect(page.getByRole('option', { name: /Relatórios/ })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Relatórios' })).toBeVisible()
  await expect(search).toBeHidden()

  // pelo botão do menu, e um ativo pelo código
  await page.getByRole('complementary').getByRole('button', { name: 'Buscar' }).click()
  await search.fill('petr4')
  await expect(page.getByRole('option').first()).toHaveText(/Abrir PETR4/)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'PETR4' })).toBeVisible()

  // Esc fecha sem fazer nada
  await page.keyboard.press('Control+k')
  await expect(search).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(search).toBeHidden()
  await expect(page.getByRole('heading', { level: 1, name: 'PETR4' })).toBeVisible()
})

test('lançamento rápido de qualquer tela: botão, atalho e busca', async ({ page }) => {
  await openPage(page, 'Calculadoras')
  await page.getByRole('complementary').getByRole('button', { name: 'Novo lançamento' }).click()
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' })
  await expect(dialog.getByLabel('Descrição')).toBeFocused()
  await dialog.getByLabel('Descrição').fill('Padaria')
  await dialog.getByLabel('Valor (R$)').fill('18.5')
  await dialog.getByRole('button', { name: 'Lançar' }).click()
  await expect(dialog.getByRole('status')).toContainText('“Padaria” foi lançado')
  await expect(dialog.getByLabel('Descrição')).toHaveValue('')
  await expect(dialog.getByLabel('Descrição')).toBeFocused() // pronto para o próximo
  await dialog.getByRole('button', { name: 'Concluir' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('heading', { level: 1, name: 'Calculadoras' })).toBeVisible() // continuou onde estava

  // atalho do teclado, já como receita pela busca
  await page.keyboard.press('Alt+Shift+N')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Despesa' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox').fill('nova receita')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('button', { name: 'Receita' })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByLabel('Descrição').fill('Freela')
  await dialog.getByLabel('Valor (R$)').fill('900')
  await dialog.getByRole('button', { name: 'Lançar' }).click()
  await expect(dialog.getByRole('status')).toContainText('“Freela” foi lançado')
  await dialog.getByRole('button', { name: 'Fechar' }).click()

  await openPage(page, 'Transações')
  await expect(page.getByRole('listitem').getByText('Padaria', { exact: true })).toBeVisible()
  await expect(page.getByRole('listitem').getByText('Freela', { exact: true })).toBeVisible()
  await expect(page.getByText('Saldo do mês').locator('..')).toContainText('881,50')
})

test('painel: saudação, primeiros passos que se marcam sozinhos e faixa de indicadores com pausa', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 2, name: /, Maria$/ })).toBeVisible()
  const steps = card(page, 'Primeiros passos')
  await expect(steps).toContainText('0 de 4 concluídos')

  await openPage(page, 'Transações')
  await addTransaction(page, { type: 'Receita', description: 'Salário', amount: '3000' })
  await openPage(page, 'Visão geral')
  await expect(steps).toContainText('1 de 4 concluídos')
  await expect(steps).toContainText('Primeira transação registrada')
  await expect(page.getByRole('heading', { level: 2, name: /, Maria$/ }).locator('..')).toContainText('Neste mês você guardou 100% do que recebeu.')

  // a faixa anda sozinha; o botão pausa (e diz o estado)
  const tape = page.getByRole('region', { name: 'Indicadores do mercado' })
  await expect(tape.getByText('Dólar').first()).toBeVisible()
  await tape.getByRole('button', { name: 'Pausar a faixa de indicadores' }).click()
  await expect(tape.getByRole('button', { name: 'Continuar a faixa de indicadores' })).toHaveAttribute('aria-pressed', 'true')

  // ocultar vale depois de recarregar
  await steps.getByRole('button', { name: 'Ocultar' }).click()
  await expect(page.getByRole('heading', { name: 'Primeiros passos' })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: /, Maria$/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Primeiros passos' })).toHaveCount(0)
})

test('com "reduzir movimento", a faixa fica parada e sem botão de pausa', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const tape = page.getByRole('region', { name: 'Indicadores do mercado' })
  await expect(tape.getByText('Dólar')).toHaveCount(1) // sem as cópias que fazem a faixa correr
  await expect(tape.getByRole('button', { name: /faixa de indicadores/ })).toHaveCount(0)
})
