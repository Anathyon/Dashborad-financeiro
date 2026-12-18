import { expect, test, type Page } from '@playwright/test'
import { card, mockExternalApis, openPage, signUp } from './helpers'
import { mockMarket } from './market-fixtures'

const sidebar = (page: Page) => page.getByRole('complementary')

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
})

test('mercado: explorar, buscar, abrir o ativo, favoritar e criar alerta de preço', async ({ page }) => {
  const calls = await mockMarket(page)
  await signUp(page)
  await openPage(page, 'Mercado')

  // explorador: a lista mais negociada já vem aberta
  await expect(page.getByRole('row').filter({ hasText: 'VALE3' })).toBeVisible()
  // juros, inflação e câmbio ficam aqui (o painel mostra a faixa resumida)
  await expect(card(page, 'Câmbio e cripto')).toContainText('Dólar')

  // busca por nome
  await page.getByLabel('Buscar ativo').fill('petro')
  const results = page.getByRole('list', { name: 'Resultados da busca' })
  await results.getByRole('link', { name: /PETR4/ }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'PETR4' })).toBeVisible()
  await expect(page.getByText('Petróleo Brasileiro S.A. Petrobras')).toBeVisible()
  await expect(page.getByText('R$ 38,00').first()).toBeVisible() // último pregão do histórico
  for (const section of ['Cotação', 'Rentabilidade', 'Indicadores', 'Proventos', 'Resultados', 'Sobre']) {
    await expect(page.getByRole('region', { name: section, exact: true })).toBeVisible()
  }
  // a página do ativo faz só duas consultas de mercado (em qualquer ordem): fundamentos (com o mensal) e o diário de 1 ano
  expect(calls.filter((c) => c.startsWith('asset=') || c.startsWith('history=')).sort()).toEqual(['asset=PETR4', 'history=PETR4&range=1y'])

  await page.getByRole('button', { name: 'Favoritar' }).click()
  await expect(page.getByRole('button', { name: 'Favorito' })).toHaveAttribute('aria-pressed', 'true')

  // alerta: a cotação (R$ 38) já está abaixo de R$ 40, então o aviso aparece no sino
  const alert = card(page, 'Alerta de preço')
  await alert.getByLabel('Preço (R$)').fill('40')
  await alert.getByRole('button', { name: 'Criar alerta' }).click()
  await expect(alert.getByText('Alerta salvo')).toBeVisible()
  await expect(alert.getByText('Avisar quando cair abaixo de R$ 40,00')).toBeVisible()
  await expect(sidebar(page).getByRole('button', { name: /^Alertas/ })).toHaveAccessibleName('Alertas: 1')
  await sidebar(page).getByRole('button', { name: /^Alertas/ }).click()
  await expect(page.getByRole('dialog', { name: 'Alertas' })).toContainText('PETR4 caiu abaixo de R$ 40,00')
  await page.keyboard.press('Escape')

  // favoritos na página do Mercado, com o alvo
  await openPage(page, 'Mercado')
  const favorites = card(page, 'Favoritos')
  await expect(favorites).toContainText('PETR4')
  await expect(favorites).toContainText('Alvo: abaixo de R$ 40,00')

  // remover o alerta: a confirmação aparece e o aviso sai do sino, mas o ativo continua favorito
  await favorites.getByRole('link', { name: /PETR4/ }).click()
  await card(page, 'Alerta de preço').getByRole('button', { name: 'Remover alerta' }).click()
  await expect(card(page, 'Alerta de preço').getByRole('status')).toHaveText('Alerta removido. O ativo continua nos favoritos.')
  await expect(sidebar(page).getByRole('button', { name: /^Alertas/ })).toHaveAccessibleName('Alertas: nenhum')
  await expect(page.getByRole('button', { name: 'Favorito' })).toHaveAttribute('aria-pressed', 'true')
})

test('ativo: código inválido e ativo inexistente explicam o que houve', async ({ page }) => {
  await mockMarket(page)
  await signUp(page)
  await page.goto('/ativos/123')
  await expect(page.getByRole('heading', { level: 1, name: 'Código inválido' })).toBeVisible()
  await page.goto('/ativos/ABCD3')
  await expect(page.getByText('Ativo não encontrado')).toBeVisible()
  await page.getByRole('link', { name: 'Voltar ao mercado' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Mercado' })).toBeVisible()
})

test('"Registrar compra" na página do ativo abre a carteira já preenchida', async ({ page }) => {
  await mockMarket(page)
  await signUp(page)
  await page.goto('/ativos/PETR4')
  await expect(page.getByRole('heading', { level: 1, name: 'PETR4' })).toBeVisible()
  await page.getByRole('link', { name: 'Registrar compra' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Investimentos' })).toBeVisible()
  await expect(page.getByLabel('Ativo', { exact: true })).toHaveValue('PETR4')
  await expect(page.getByLabel('Quantidade')).toBeFocused()
})

test('sem conseguir atualizar, o ativo continua com os últimos dados salvos e diz de quando são', async ({ page }) => {
  await mockMarket(page)
  await signUp(page)
  await page.goto('/ativos/PETR4')
  await expect(page.getByText('R$ 38,00').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Indicadores', exact: true })).toBeVisible()

  // os dados salvos no aparelho ficam com 7 horas (já velhos: a página tenta atualizar) e o proxy sai do ar
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith('findash:mercado:')) continue
      const saved = JSON.parse(localStorage.getItem(key) ?? '{}') as { at: number }
      localStorage.setItem(key, JSON.stringify({ ...saved, at: saved.at - 7 * 3600_000 }))
    }
  })
  await page.unroute('**/api/quote*')
  await page.route('**/api/quote*', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"upstream_unavailable"}' }))
  await page.reload()

  // a página abre na hora com o que estava salvo e, quando a atualização desiste, avisa
  await expect(page.getByRole('heading', { level: 1, name: 'PETR4' })).toBeVisible()
  await expect(page.getByText('R$ 38,00').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Indicadores', exact: true })).toBeVisible()
  const notice = page.getByRole('alert').filter({ hasText: 'Não deu para atualizar agora' })
  await expect(notice).toContainText(/Mostrando os dados salvos (hoje|ontem) às \d\d:\d\d/, { timeout: 15_000 })
  await expect(page.getByText('Ativo não encontrado')).toHaveCount(0)
})
