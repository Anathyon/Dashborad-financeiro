import { expect, test, type Page } from '@playwright/test'
import { addInvestment, addTransaction, json, mockExternalApis, signUp } from './helpers'

test.use({ viewport: { width: 390, height: 844 } })

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  await signUp(page)
})

const goTo = async (page: Page, link: string) => {
  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: link }).click()
}

test('o menu abre em gaveta, navega, fecha (link, Esc e botão) e permite sair', async ({ page }) => {
  // abaixo de 768 px não há barra lateral: só o botão de menu
  await expect(page.getByRole('link', { name: 'Transações' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Abrir menu' }).click()
  const drawer = page.getByRole('dialog', { name: 'Menu' })
  await expect(drawer).toBeVisible()
  await drawer.getByRole('link', { name: 'Transações' }).click()
  await expect(page.getByRole('heading', { name: 'Transações', level: 1 })).toBeVisible()
  await expect(drawer).toBeHidden() // fecha ao navegar
  await expect(page).toHaveTitle('Transações · FinDash')

  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()

  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await page.getByRole('button', { name: 'Fechar menu' }).click()
  await expect(drawer).toBeHidden()

  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await expect(drawer.getByText('Maria Teste')).toBeVisible()
  await drawer.getByRole('button', { name: 'Sair' }).click()
  await expect(page).toHaveURL(/\/login/)
})

test('a gaveta fecha ao voltar com o botão do navegador e ao ampliar a janela', async ({ page }) => {
  await goTo(page, 'Transações')
  await expect(page.getByRole('heading', { name: 'Transações', level: 1 })).toBeVisible()

  await page.getByRole('button', { name: 'Abrir menu' }).click()
  const drawer = page.getByRole('dialog', { name: 'Menu' })
  await expect(drawer).toBeVisible()
  await page.goBack() // Voltar do navegador troca a rota com a gaveta aberta
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible()
  await expect(drawer).toBeHidden()

  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await expect(drawer).toBeVisible()
  await page.setViewportSize({ width: 1024, height: 768 }) // vira desktop: a barra lateral assume e a página não fica inerte
  await expect(drawer).toBeHidden()
  await expect(page.getByRole('complementary').getByRole('link', { name: 'Transações' })).toBeVisible()
})

test('nenhuma página rola na horizontal, mesmo com texto longo e valores de sete dígitos', async ({ page }) => {
  // nove recarregamentos completos da página: com o emulador, um deles às vezes leva mais de 10 s para conectar
  test.setTimeout(90_000)
  await page.route('**/api/quote*', (r) => json(r, { symbol: 'PETR4', name: 'Petrobras', price: 1234.5678, changePct: 1 }))

  await goTo(page, 'Transações')
  await addTransaction(page, { type: 'Despesa', description: 'DescricaoMuitoLongaSemEspacos'.repeat(4), amount: '1234567.89' })
  await addTransaction(page, { type: 'Receita', description: 'Venda do apartamento', amount: '2345678.9' })
  await goTo(page, 'Investimentos')
  await addInvestment(page, { ticker: 'PETR4', quantity: '1000', price: '1234.5678' })
  await expect(page.getByRole('row').filter({ hasText: 'PETR4' })).toBeVisible()

  for (const path of ['/', '/transacoes', '/investimentos', '/investimentos?aba=proventos', '/investimentos?aba=evolucao', '/investimentos?aba=ir', '/noticias', '/relatorios', '/calculadoras']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('main')).toBeVisible()
    if (path === '/') await page.getByText('Ver dados em tabela').click() // aberta, a tabela do gráfico é o trecho mais largo da página
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `rolagem horizontal em ${path}`).toBeLessThanOrEqual(0)
  }
})
