import { expect, test } from '@playwright/test'
import { addInvestment, card, json, mockExternalApis, openPage, signUp } from './helpers'

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  await signUp(page)
  await openPage(page, 'Investimentos')
})

test('compras do mesmo ativo viram uma posição (preço médio ponderado) com uma única cotação', async ({ page }) => {
  let quoteCalls = 0
  await page.route('**/api/quote*', (r) => {
    quoteCalls++
    return json(r, { symbol: 'PETR4', name: 'Petrobras', price: 55, changePct: 1 })
  })
  await addInvestment(page, { ticker: 'PETR4', quantity: '10', price: '40' })
  await addInvestment(page, { ticker: 'petr4', quantity: '10', price: '60' })

  // uma só linha em Posições (além do cabeçalho): 20 unidades a R$ 50,00 de preço médio
  const positions = card(page, 'Posições')
  await expect(positions.getByRole('row')).toHaveCount(2)
  const row = positions.getByRole('row').filter({ hasText: 'PETR4' })
  await expect(row.getByRole('cell').nth(1)).toHaveText('20')
  await expect(row).toContainText('50,00') // preço médio ponderado
  await expect(row).toContainText('55,00') // cotação
  await expect(row).toContainText('1.100,00') // valor atual
  await expect(row).toContainText('10,00%') // resultado sobre o custo de R$ 1.000,00
  await expect(card(page, 'Operações registradas').getByRole('listitem')).toHaveCount(2)
  expect(quoteCalls).toBe(1)

  // Relatórios: um cartão só para o ativo
  await openPage(page, 'Relatórios')
  await page.getByRole('button', { name: 'Fontes dos ativos' }).click()
  await expect(page.getByRole('heading', { name: 'PETR4', level: 2 })).toHaveCount(1)
})

test('avisa campo a campo antes de gravar e checa o código conforme o tipo do ativo', async ({ page }) => {
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByText('Informe o ativo')).toBeVisible()
  await expect(page.getByText('Informe a quantidade')).toBeVisible()
  await expect(page.getByText('Informe o preço')).toBeVisible()

  // ação precisa de um código da B3; o erro aparece junto dos demais, sem esperar corrigi-los
  await page.getByLabel('Ativo').fill('AB')
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByText('Use o código da B3, como PETR4 ou HGLG11')).toBeVisible()
  await expect(page.getByText('Informe a quantidade')).toBeVisible()

  await page.getByLabel('Ativo').fill('PETR4')
  await page.getByLabel('Quantidade').fill('0')
  await page.getByLabel('Preço (R$)').fill('-1')
  await page.getByLabel('Data').fill('')
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByText('A quantidade deve ser maior que zero')).toBeVisible()
  await expect(page.getByText('O preço deve ser maior que zero')).toBeVisible()
  await expect(page.getByText('Informe uma data válida')).toBeVisible()
  await expect(page.getByText('Use o código da B3')).toHaveCount(0)
  await expect(page.getByLabel('Quantidade')).toHaveAttribute('aria-invalid', 'true')
})

test('preço médio aceita 4 casas e é gravado sem arredondar; editar e remover uma compra', async ({ page }) => {
  await page.route('**/api/quote*', (r) => json(r, { symbol: 'VALE3', name: 'Vale', price: 40, changePct: 0 }))
  await addInvestment(page, { ticker: 'VALE3', quantity: '100', price: '38.4567' })
  const lots = card(page, 'Operações registradas')
  await expect(lots.getByRole('listitem')).toHaveCount(1)

  // formulário pronto para a próxima compra: campos limpos e foco no ativo
  await expect(page.getByLabel('Ativo')).toHaveValue('')
  await expect(page.getByLabel('Ativo')).toBeFocused()

  await page.getByRole('button', { name: 'Editar compra de VALE3' }).click()
  await expect(page.getByLabel('Preço (R$)')).toHaveValue('38.4567')
  await page.getByLabel('Quantidade').fill('150')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(lots).toContainText('150 ×')

  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Excluir compra de VALE3' }).click()
  await expect(page.getByText('Nenhum investimento cadastrado.')).toBeVisible()
})

test('cripto usa cotação própria; a alocação por tipo só aparece com mais de uma classe', async ({ page }) => {
  await page.route('**/api/quote*', (r) => json(r, { symbol: 'PETR4', name: 'Petrobras', price: 50, changePct: 1 }))
  await page.route('https://economia.awesomeapi.com.br/json/last/BTC-BRL', (r) =>
    json(r, { BTCBRL: { code: 'BTC', name: 'Bitcoin/Real Brasileiro', bid: '300000', pctChange: '2' } }))

  await addInvestment(page, { ticker: 'PETR4', quantity: '10', price: '40' })
  await expect(card(page, 'Posições')).toContainText('PETR4')
  await expect(page.getByRole('heading', { name: 'Alocação por tipo' })).toHaveCount(0) // uma classe só: nada a comparar

  await addInvestment(page, { ticker: 'btc', type: 'Cripto', quantity: '0.01', price: '250000' })
  const btc = card(page, 'Posições').getByRole('row').filter({ hasText: 'BTC' })
  await expect(btc).toContainText('300.000,00') // cotação
  await expect(btc).toContainText('3.000,00') // valor atual: 0,01 × 300 mil
  await expect(btc).toContainText('500,00') // resultado: 3.000 − 2.500

  const allocation = card(page, 'Alocação por tipo')
  await expect(allocation).toContainText('Ação')
  await expect(allocation).toContainText('Cripto')
})
