import { expect, test } from '@playwright/test'
import { addAccount, addTransaction, mockExternalApis, openPage, signUp } from './helpers'

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  page.on('dialog', (d) => d.accept())
  await signUp(page)
})

const balance = (page: import('@playwright/test').Page, name: string) => page.getByLabel(`Saldo de ${name}`)

test('contas e cartão: saldos, fatura aberta, transferência (pagamento) e exclusão', async ({ page }) => {
  await openPage(page, 'Contas')
  await expect(page.getByRole('heading', { name: 'Contas', level: 1 })).toBeVisible()
  await expect(page.getByText('Nenhuma conta cadastrada')).toBeVisible()

  await addAccount(page, { name: 'Itaú', kind: 'Conta corrente', initialBalance: '1000' })

  // cartão exige dia de fechamento e de vencimento
  await page.getByLabel('Nome da conta').fill('Nubank')
  await page.getByLabel('Tipo de conta').selectOption({ label: 'Cartão de crédito' })
  await page.getByRole('button', { name: 'Adicionar conta' }).click()
  await expect(page.getByText('Informe o dia de fechamento da fatura')).toBeVisible()
  await expect(page.getByText('Informe o dia de vencimento')).toBeVisible()
  await page.getByLabel('Dia do fechamento').fill('10')
  await page.getByLabel('Dia do vencimento').fill('17')
  await page.getByLabel(/^Limite do cartão/).fill('5000')
  await page.getByRole('button', { name: 'Adicionar conta' }).click()

  await expect(balance(page, 'Itaú')).toHaveText('R$ 1.000,00')
  await expect(balance(page, 'Nubank')).toHaveText('R$ 0,00')
  await expect(page.getByText('Limite disponível:')).toContainText('R$ 5.000,00 de R$ 5.000,00')

  // compra no cartão (lançamento de hoje cai na fatura aberta)
  await openPage(page, 'Transações')
  await page.getByLabel('Descrição').fill('Mercado')
  await page.getByLabel('Valor (R$)').fill('200')
  await page.getByLabel('Conta', { exact: true }).selectOption({ label: 'Nubank' })
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByRole('listitem').getByText(/· Nubank/)).toBeVisible()

  await openPage(page, 'Contas')
  await expect(balance(page, 'Nubank')).toHaveText('-R$ 200,00')
  await expect(page.getByText('Fatura aberta:')).toContainText('R$ 200,00')
  await expect(page.getByText('Faturas fechadas a pagar:')).toContainText('R$ 0,00')
  await expect(page.getByText('Limite disponível:')).toContainText('R$ 4.800,00 de R$ 5.000,00')

  // pagamento parcial da fatura: transferência da conta corrente para o cartão
  await page.getByLabel('De', { exact: true }).selectOption({ label: 'Itaú' })
  await page.getByLabel('Para', { exact: true }).selectOption({ label: 'Nubank' })
  await page.getByLabel(/^Valor \(/).fill('150')
  await page.getByRole('button', { name: 'Transferir' }).click()
  await expect(balance(page, 'Itaú')).toHaveText('R$ 850,00')
  await expect(balance(page, 'Nubank')).toHaveText('-R$ 50,00')
  await expect(page.getByLabel('Transferências registradas').getByRole('listitem')).toHaveCount(1)

  // o patrimônio soma os saldos (850 − 50) e a dívida mostra o saldo negativo do cartão
  await expect(page.getByText('Patrimônio em contas').locator('xpath=following-sibling::p[1]')).toHaveText('R$ 800,00')

  await page.getByRole('button', { name: /Excluir transferência/ }).click()
  await expect(balance(page, 'Itaú')).toHaveText('R$ 1.000,00')
  await expect(balance(page, 'Nubank')).toHaveText('-R$ 200,00')

  // arquivar tira a conta dos formulários e dos totais, mas ela continua na lista
  await page.getByRole('button', { name: 'Arquivar conta Itaú' }).click()
  await expect(page.getByText('arquivada')).toBeVisible()
  await openPage(page, 'Transações')
  await expect(page.getByLabel('Conta', { exact: true }).getByRole('option', { name: 'Itaú' })).toHaveCount(0)
})

test('moeda estrangeira: patrimônio convertido pela cotação e transferência entre moedas', async ({ page }) => {
  await openPage(page, 'Contas')
  await addAccount(page, { name: 'Real', kind: 'Conta corrente', initialBalance: '1000' })
  await addAccount(page, { name: 'Wise', kind: 'Conta corrente', currency: 'Dólar (US$)', initialBalance: '100' })

  await expect(balance(page, 'Wise')).toHaveText('US$ 100,00')
  await expect(page.getByText('≈ R$ 550,00')).toBeVisible() // 100 × 5,50
  const net = page.getByText('Patrimônio em contas').locator('xpath=following-sibling::p[1]')
  await expect(net).toHaveText('R$ 1.550,00')

  // entre moedas diferentes é preciso informar quanto chegou
  await page.getByLabel('De', { exact: true }).selectOption({ label: 'Real' })
  await page.getByLabel('Para', { exact: true }).selectOption({ label: 'Wise' })
  await page.getByLabel(/^Valor \(/).first().fill('550')
  await page.getByRole('button', { name: 'Transferir' }).click()
  await expect(page.getByText('Informe quanto chegou em USD')).toBeVisible()
  await page.getByLabel(/^Valor recebido/).fill('100')
  await page.getByRole('button', { name: 'Transferir' }).click()
  await expect(balance(page, 'Real')).toHaveText('R$ 450,00')
  await expect(balance(page, 'Wise')).toHaveText('US$ 200,00')
  await expect(net).toHaveText('R$ 1.550,00')

  // despesa de US$ 10 na conta em dólar: aparece em dólar na lista e entra convertida (R$ 55) nos totais do mês
  await openPage(page, 'Transações')
  await page.getByLabel('Descrição').fill('Assinatura')
  await page.getByLabel('Valor (R$)').fill('10')
  await page.getByLabel('Conta', { exact: true }).selectOption({ label: 'Wise' })
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByRole('listitem').getByText('− US$ 10,00')).toBeVisible()
  await expect(page.getByText('Despesas', { exact: true }).locator('xpath=following-sibling::p[1]')).toHaveText('R$ 55,00')
})

test('lançamentos antigos sem conta podem ser vinculados de uma vez', async ({ page }) => {
  await openPage(page, 'Transações')
  await addTransaction(page, { type: 'Receita', description: 'Salário', amount: '3000' })
  await addTransaction(page, { type: 'Despesa', description: 'Aluguel', amount: '1000' })

  await openPage(page, 'Contas')
  await addAccount(page, { name: 'Itaú', kind: 'Conta corrente', initialBalance: '0' })
  await expect(balance(page, 'Itaú')).toHaveText('R$ 0,00')
  await expect(page.getByRole('heading', { name: 'Lançamentos sem conta (2)' })).toBeVisible()
  await page.getByRole('button', { name: 'Vincular 2 lançamentos' }).click()
  await expect(balance(page, 'Itaú')).toHaveText('R$ 2.000,00')
  await expect(page.getByRole('heading', { name: /Lançamentos sem conta/ })).toHaveCount(0)
})
