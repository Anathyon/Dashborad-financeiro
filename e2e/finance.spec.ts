import { expect, test } from '@playwright/test'
import { addTransaction, json, mockExternalApis, openPage, signUp } from './helpers'

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  await signUp(page)
})

test('transações: criar, validar, editar, excluir e refletir no resumo', async ({ page }) => {
  await openPage(page, 'Transações')

  // validação de formulário
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByText('Descreva a transação')).toBeVisible()
  await expect(page.getByText('Informe o valor')).toBeVisible()

  await addTransaction(page, { type: 'Receita', description: 'Salário', amount: '5000' })
  await addTransaction(page, { type: 'Despesa', description: 'Aluguel', amount: '1500.50' })
  await expect(page.getByText('Saldo do mês').locator('..')).toContainText('3.499,50')

  // editar
  await page.getByRole('listitem').filter({ hasText: 'Aluguel' }).getByRole('button', { name: 'Editar' }).click()
  await page.getByLabel('Valor (R$)').fill('1000')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Saldo do mês').locator('..')).toContainText('4.000,00')

  // dashboard reflete
  await openPage(page, 'Visão geral')
  await expect(page.getByText('Taxa de poupança').locator('..')).toContainText('80,0%')
  // a faixa repete o conteúdo para correr sem emendas: basta a primeira ocorrência
  await expect(page.getByRole('region', { name: 'Indicadores do mercado' }).getByText('Dólar').first()).toBeVisible()

  // excluir (confirmação)
  await openPage(page, 'Transações')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('listitem').filter({ hasText: 'Aluguel' }).getByRole('button', { name: 'Excluir' }).click()
  await expect(page.getByText('Aluguel')).toHaveCount(0)
  await expect(page.getByText('Saldo do mês').locator('..')).toContainText('5.000,00')
})

test('dados persistem após recarregar a página', async ({ page }) => {
  await openPage(page, 'Transações')
  await addTransaction(page, { type: 'Despesa', description: 'Persistente', amount: '10' })
  await page.reload()
  await expect(page.getByText('Persistente')).toBeVisible()
})

test('investimentos: cotação via proxy, resultado e relatórios', async ({ page }) => {
  await page.route('**/api/quote*', (r) => json(r, { symbol: 'PETR4', name: 'Petrobras', price: 50, changePct: 1 }))
  await openPage(page, 'Investimentos')
  await page.getByLabel('Ativo').fill('petr4')
  await page.getByLabel('Quantidade').fill('10')
  await page.getByLabel('Preço (R$)').fill('40')
  await page.getByRole('button', { name: 'Adicionar' }).click()

  const row = page.getByRole('row').filter({ hasText: 'PETR4' })
  await expect(row).toContainText('50,00')
  await expect(row).toContainText('25,00%')
  await expect(page.locator('p', { hasText: /^Resultado em aberto$/ }).locator('..')).toContainText('100,00')

  await openPage(page, 'Relatórios')
  await page.getByRole('button', { name: 'Fontes dos ativos' }).click()
  const link = page.getByRole('link', { name: /Status Invest/ })
  await expect(link).toHaveAttribute('href', 'https://statusinvest.com.br/acoes/petr4')
  await expect(link).toHaveAttribute('rel', /noopener/)
})

test('investimentos: fallback amigável quando a cotação falha', async ({ page }) => {
  await page.route('**/api/quote*', (r) => json(r, { error: 'rate_limited' }, 429))
  await openPage(page, 'Investimentos')
  await page.getByLabel('Ativo').fill('VALE3')
  await page.getByLabel('Quantidade').fill('2')
  await page.getByLabel('Preço (R$)').fill('60')
  await page.getByRole('button', { name: 'Adicionar' }).click()

  await expect(page.getByRole('alert')).toContainText('Limite de consultas atingido')
  const row = page.getByRole('row').filter({ hasText: 'VALE3' })
  await expect(row).toContainText('indisp.')
  await expect(row).toContainText('120,00') // cai para o preço de compra
})

test('funciona offline: grava localmente sem travar o formulário e sincroniza ao voltar', async ({ page, context }) => {
  await openPage(page, 'Transações')
  await expect(page.getByRole('heading', { name: 'Transações' })).toBeVisible() // página já carregada
  await context.setOffline(true)

  await addTransaction(page, { type: 'Despesa', description: 'Feita offline', amount: '42' })
  await expect(page.getByLabel('Descrição')).toHaveValue('')          // formulário liberado, sem esperar o servidor
  await expect(page.getByRole('button', { name: 'Adicionar' })).toBeEnabled()
  await addTransaction(page, { type: 'Despesa', description: 'Segunda offline', amount: '8' })

  await context.setOffline(false)
  await page.reload()
  await expect(page.getByRole('listitem').getByText('Feita offline')).toBeVisible()
  await expect(page.getByRole('listitem').getByText('Segunda offline')).toBeVisible()
})

test('falha ao carregar uma página mostra tela amigável e mantém o menu', async ({ page }) => {
  // casa com o módulo do servidor de desenvolvimento (src/features/investments/InvestmentsPage.tsx)
  // e com o chunk do build de produção (assets/InvestmentsPage-<hash>.js)
  await page.route('**/*InvestmentsPage*', (r) => r.abort())
  await page.getByRole('link', { name: 'Investimentos' }).click() // sem openPage: o título nunca aparece porque a página falha
  await expect(page.getByRole('alert')).toContainText('Não foi possível carregar esta página')
  await expect(page.getByText('Hey developer')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Recarregar' })).toBeVisible()
  // o resto do app continua navegável
  await openPage(page, 'Calculadoras')
  await expect(page.getByRole('heading', { name: 'Calculadoras' })).toBeVisible()
})
