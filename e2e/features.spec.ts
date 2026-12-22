import { expect, test } from '@playwright/test'
import { card, json, mockExternalApis, openPage, signUp } from './helpers'
import { mockMarket } from './market-fixtures'

test.describe('calculadoras', () => {
  test.beforeEach(async ({ page }) => {
    await mockExternalApis(page, { cdi: 10 })
    await signUp(page)
    await openPage(page, 'Calculadoras')
  })

  test('juros compostos', async ({ page }) => {
    await page.getByLabel('Valor inicial').fill('1000')
    await page.getByLabel('Aporte mensal').fill('0')
    await page.getByLabel('Taxa de juros anual').fill('12')
    await page.getByLabel('Período').fill('1')
    await expect(page.getByText('Valor final').locator('..')).toContainText('1.120,00')
    await page.getByLabel('Período').fill('')
    await expect(page.getByText(/Preencha os campos/)).toBeVisible()
  })

  test('preço justo: Graham, Bazin e Gordon', async ({ page }) => {
    await page.getByRole('button', { name: 'Preço teto / justo' }).click()
    await expect(page.getByRole('main')).not.toContainText('NaN') // campos vazios não podem virar "R$ NaN"
    await page.getByLabel('Lucro por ação (LPA)').fill('4')
    await page.getByLabel('Valor patrimonial por ação (VPA)').fill('25')
    await expect(page.getByText('Preço justo', { exact: true }).locator('..')).toContainText('47,43')
    await page.getByLabel('Cotação atual (opcional)').fill('40')
    await expect(page.getByText('Margem de segurança').locator('..')).toContainText('15,67%')

    await page.getByLabel('Método').selectOption('bazin')
    await page.getByLabel('Dividendos por ação (12 meses)').fill('3')
    await expect(page.getByText('Preço teto', { exact: true }).locator('..')).toContainText('50,00')

    await page.getByLabel('Método').selectOption('gordon')
    await page.getByLabel('Próximo dividendo por ação (D1)').fill('2')
    await page.getByLabel('Retorno exigido (k)').fill('4')
    await expect(page.getByText(/k\) precisa ser maior/)).toBeVisible()
  })

  test('renda fixa usa o CDI oficial e permite sobrescrever', async ({ page }) => {
    await page.getByRole('button', { name: 'Renda fixa' }).click()
    await expect(page.getByLabel('CDI anual')).toHaveValue('10')
    await expect(page.getByText(/CDI do Banco Central em 02\/12\/2026/)).toBeVisible()
    await expect(page.getByText('10.825,00')).toBeVisible()   // CDB líquido
    await expect(page.getByText('10.900,00').first()).toBeVisible() // LCI
    await page.getByLabel('CDI anual').fill('12')
    await expect(page.getByLabel('CDI anual')).toHaveValue('12')
  })

  test('independência financeira', async ({ page }) => {
    await page.getByRole('button', { name: 'Independência financeira' }).click()
    await expect(page.getByText('Patrimônio necessário').locator('..')).toContainText('1.200.000,00')
    await page.getByLabel(/Retorno real anual/).fill('0')
    await expect(page.getByText(/retorno real maior que zero/)).toBeVisible()
  })

  test('financiamento Price e SAC', async ({ page }) => {
    await page.getByRole('button', { name: 'Financiamento' }).click()
    await expect(page.getByText('Parcela', { exact: true }).first()).toBeVisible()
    await page.getByLabel('Sistema').selectOption('sac')
    await expect(page.getByText('Primeira parcela', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: /Ver todas as 360 parcelas/ }).click()
    await expect(page.getByRole('row')).toHaveCount(361 + 0)
  })
})

test.describe('notícias e mercado com falhas de API', () => {
  test('lista notícias e descarta links perigosos', async ({ page }) => {
    await mockExternalApis(page)
    await signUp(page)
    await openPage(page, 'Notícias')
    await expect(page.getByText('Selic é mantida pelo Copom')).toBeVisible()
    await expect(page.getByText('Link malicioso')).toHaveCount(0)
    await expect(page.getByRole('link', { name: /Selic é mantida/ })).toHaveAttribute('href', 'https://exemplo.com/selic')
  })

  test('mostra fallback e se recupera ao tentar novamente', async ({ page }) => {
    await mockExternalApis(page)
    let failing = true
    await page.route('https://api.rss2json.com/**', (r) =>
      failing ? r.fulfill({ status: 503, body: 'x', headers: { 'access-control-allow-origin': '*' } })
        : json(r, { status: 'ok', items: [{ title: 'Voltou', link: 'https://ok.com/a', pubDate: '2026-12-03 10:00:00', description: '' }] }))
    await signUp(page)
    await openPage(page, 'Notícias')

    await expect(page.getByRole('alert')).toContainText('O serviço está instável', { timeout: 20_000 })
    await expect(page.getByRole('link', { name: 'InfoMoney' }).last()).toHaveAttribute('href', 'https://www.infomoney.com.br/')
    failing = false
    await page.getByRole('button', { name: 'Tentar novamente' }).click()
    await expect(page.getByText('Voltou')).toBeVisible()
  })

  test('indicadores degradam com elegância quando tudo falha', async ({ page }) => {
    await page.route('https://api.bcb.gov.br/**', (r) => r.abort())
    await page.route('https://economia.awesomeapi.com.br/**', (r) => r.abort())
    await mockMarket(page)
    await signUp(page)
    // no painel, a faixa de indicadores simplesmente não aparece; nada de erro no topo da tela inicial
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    // no Mercado, cada quadro explica a falha e oferece tentar de novo; o resto da página segue funcionando
    await openPage(page, 'Mercado')
    await expect(card(page, 'Indicadores do Banco Central').getByRole('alert')).toBeVisible({ timeout: 20_000 })
    await expect(card(page, 'Câmbio e cripto').getByRole('alert')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('row').filter({ hasText: 'VALE3' })).toBeVisible()
  })

  test('com o Banco Central fora do ar, os indicadores mostram o último valor salvo e a data dele', async ({ page }) => {
    await mockExternalApis(page, { cdi: 10 })
    await mockMarket(page)
    await signUp(page)
    await openPage(page, 'Mercado')
    const indicators = card(page, 'Indicadores do Banco Central')
    await expect(indicators.getByRole('listitem').filter({ hasText: 'CDI' })).toContainText('02/12/2026')
    await page.unroute('https://api.bcb.gov.br/**')
    await page.route('https://api.bcb.gov.br/**', (r) => r.abort())
    await page.reload()
    await expect(indicators.getByRole('listitem').filter({ hasText: 'CDI' })).toContainText('10,00% a.a.')
    await expect(indicators.getByRole('listitem').filter({ hasText: 'CDI' })).toContainText('02/12/2026')
    await expect(indicators).not.toContainText('indisponível')
    await expect(indicators.getByRole('alert')).toHaveCount(0)
  })

  test('navegação para rota inexistente não quebra o app', async ({ page }) => {
    await mockExternalApis(page)
    await signUp(page)
    await page.goto('/nao-existe')
    await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Visão geral', exact: true })).toBeVisible() // o menu continua lá
    await page.getByRole('link', { name: 'Ir para a visão geral' }).click()
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  })
})
