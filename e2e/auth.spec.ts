import { expect, test } from '@playwright/test'
import { addTransaction, mockExternalApis, openPage, signIn, signUp } from './helpers'

test.beforeEach(({ page }) => mockExternalApis(page))

test('rotas protegidas redirecionam para o login', async ({ page }) => {
  for (const path of ['/', '/transacoes', '/investimentos', '/relatorios', '/calculadoras']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/login/)
  }
})

test('cadastro, logout e novo login', async ({ page }) => {
  const { email, password, name } = await signUp(page)
  // o menu aparece duas vezes no HTML (barra lateral e gaveta do celular): escopo na barra lateral
  await expect(page.getByRole('complementary').getByText(name)).toBeVisible()
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page).toHaveURL(/\/login/)

  await signIn(page, email, password)
})

// Regressão: depois do cadastro, a tela de login (já desmontada) navegava para a Visão geral quando o salvamento do nome
// terminava e atropelava o primeiro clique no menu. O atraso no updateProfile torna a corrida determinística.
test('o primeiro clique no menu logo após o cadastro não é desfeito', async ({ page }) => {
  await page.route('**/identitytoolkit.googleapis.com/v1/accounts:update**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500))
    await route.continue()
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await page.getByLabel('Nome').fill('Pressa')
  await page.getByLabel('E-mail').fill(`pressa${Date.now()}@teste.com`)
  await page.getByLabel('Senha', { exact: true }).fill('Senha1234')
  await page.getByLabel(/^Li e aceito/).check()
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible()
  await openPage(page, 'Calculadoras')
  // depois que o nome terminou de salvar, a pessoa continua onde clicou
  await page.waitForTimeout(3500)
  await expect(page).toHaveURL(/\/calculadoras$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Calculadoras' })).toBeVisible()
})

test('mostra erros amigáveis no login', async ({ page }) => {
  const { email } = await signUp(page)
  await page.getByRole('button', { name: 'Sair' }).click()

  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill('SenhaErrada1')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.')

  await page.getByLabel('E-mail').fill('invalido')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByText('E-mail inválido')).toBeVisible()
  await expect(page.getByLabel('E-mail')).toHaveAttribute('aria-invalid', 'true')
})

test('cadastro rejeita e-mail repetido e senha fraca', async ({ page }) => {
  const { email } = await signUp(page)
  await page.getByRole('button', { name: 'Sair' }).click()
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()

  await page.getByLabel('E-mail').fill('novo@teste.com')
  await page.getByLabel('Senha', { exact: true }).fill('abcdefgh')
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  // a regra aparece junto ao campo (e não em um aviso solto) e o campo fica marcado como inválido
  await expect(page.getByText('Use ao menos 8 caracteres, com letras e números')).toBeVisible()
  await expect(page.getByLabel('Senha', { exact: true })).toHaveAttribute('aria-invalid', 'true')

  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill('Senha1234')
  await page.getByLabel(/^Li e aceito/).check()
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Este e-mail já está cadastrado.')
})

test('senha pode ser exibida e ocultada', async ({ page }) => {
  await page.goto('/login')
  // `exact` + associação por `for`: o botão não entra no nome acessível do campo
  const password = page.getByLabel('Senha', { exact: true })
  await password.fill('Senha1234')
  await expect(password).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Mostrar senha' }).click()
  await expect(password).toHaveAttribute('type', 'text')
  await expect(page.getByRole('button', { name: 'Ocultar senha' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Ocultar senha' }).click()
  await expect(password).toHaveAttribute('type', 'password')
})

test('cadastro vazio mostra os erros por campo e eles somem ao trocar de modo', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click() // vira o modo de cadastro
  await expect(page.getByText('Mínimo de 8 caracteres, com letras e números')).toBeVisible() // dica permanente
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click() // envia vazio
  await expect(page.getByText('E-mail inválido')).toBeVisible()
  await expect(page.getByText('Use ao menos 8 caracteres, com letras e números')).toBeVisible()
  await expect(page.getByLabel('E-mail')).toHaveAttribute('aria-describedby', /.+/)

  await page.getByRole('button', { name: 'Já tenho conta' }).click()
  await expect(page.getByText('E-mail inválido')).toHaveCount(0)
  await expect(page.getByText('Use ao menos 8 caracteres, com letras e números')).toHaveCount(0)
})

test('recuperar senha exige um e-mail válido e confirma o envio', async ({ page }) => {
  const { email } = await signUp(page)
  await page.getByRole('button', { name: 'Sair' }).click()

  await page.getByRole('button', { name: 'Esqueci a senha' }).click()
  await expect(page.getByRole('alert')).toHaveText('Informe um e-mail válido para recuperar a senha.')

  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('button', { name: 'Esqueci a senha' }).click()
  await expect(page.getByRole('status')).toHaveText('Enviamos um link de recuperação ao seu e-mail.')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('título da aba e marcos de navegação acompanham a tela', async ({ page }) => {
  await page.goto('/login')
  await expect(page).toHaveTitle('Entrar · FinDash')
  await expect(page.getByRole('main')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Entre na sua conta' })).toBeVisible()
  await expect(page.getByRole('form', { name: 'Entre na sua conta' })).toBeVisible()
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await expect(page).toHaveTitle('Criar conta · FinDash')
  await expect(page.getByRole('heading', { level: 1, name: 'Crie sua conta gratuita' })).toBeVisible()
})

test('cada usuário só vê os próprios dados', async ({ page, browser }) => {
  await signUp(page)
  await openPage(page, 'Transações')
  await addTransaction(page, { type: 'Despesa', description: 'Segredo da Maria', amount: '99' })

  const other = await browser.newContext()
  const p2 = await other.newPage()
  await mockExternalApis(p2)
  await signUp(p2, undefined, 'Outra1234', 'João')
  await openPage(p2, 'Transações')
  await expect(p2.getByText('Nenhuma transação neste mês.')).toBeVisible()
  await expect(p2.getByText('Segredo da Maria')).toHaveCount(0)
  await other.close()
})
