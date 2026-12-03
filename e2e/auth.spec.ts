import { expect, test } from '@playwright/test'
import { addTransaction, mockExternalApis, signUp } from './helpers'

test.beforeEach(({ page }) => mockExternalApis(page))

test('rotas protegidas redirecionam para o login', async ({ page }) => {
  for (const path of ['/', '/transacoes', '/investimentos', '/relatorios', '/calculadoras']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/login/)
  }
})

test('cadastro, logout e novo login', async ({ page }) => {
  const { email, password, name } = await signUp(page)
  await expect(page.getByText(name)).toBeVisible()
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page).toHaveURL(/\/login/)

  await page.getByPlaceholder('E-mail').fill(email)
  await page.getByPlaceholder('Senha').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
})

test('mostra erros amigáveis no login', async ({ page }) => {
  const { email } = await signUp(page)
  await page.getByRole('button', { name: 'Sair' }).click()

  await page.getByPlaceholder('E-mail').fill(email)
  await page.getByPlaceholder('Senha').fill('SenhaErrada1')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.')

  await page.getByPlaceholder('E-mail').fill('invalido')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByText('E-mail inválido')).toBeVisible()
})

test('cadastro rejeita e-mail repetido e senha fraca', async ({ page }) => {
  const { email } = await signUp(page)
  await page.getByRole('button', { name: 'Sair' }).click()
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()

  await page.getByPlaceholder('E-mail').fill('novo@teste.com')
  await page.getByPlaceholder('Senha').fill('abcdefgh')
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('letras e números')

  await page.getByPlaceholder('E-mail').fill(email)
  await page.getByPlaceholder('Senha').fill('Senha1234')
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Este e-mail já está cadastrado.')
})

test('cada usuário só vê os próprios dados', async ({ page, browser }) => {
  await signUp(page)
  await page.getByRole('link', { name: 'Transações' }).click()
  await addTransaction(page, { type: 'Despesa', description: 'Segredo da Maria', amount: '99' })

  const other = await browser.newContext()
  const p2 = await other.newPage()
  await mockExternalApis(p2)
  await signUp(p2, undefined, 'Outra1234', 'João')
  await p2.getByRole('link', { name: 'Transações' }).click()
  await expect(p2.getByText('Nenhuma transação neste mês.')).toBeVisible()
  await expect(p2.getByText('Segredo da Maria')).toHaveCount(0)
  await other.close()
})
