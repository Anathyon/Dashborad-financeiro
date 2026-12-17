import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { format, subMonths } from 'date-fns'
import { addTransaction, card, mockExternalApis, openPage, signUp } from './helpers'

const thisMonthDay = (day = '01') => `${format(new Date(), 'yyyy-MM')}-${day}`
const lastMonthDay = (day = '15') => `${format(subMonths(new Date(), 1), 'yyyy-MM')}-${day}`

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  await signUp(page)
})

test('painel vazio convida a registrar; depois mostra categorias, últimas transações e a tabela do gráfico', async ({ page }) => {
  await expect(page.getByText('Comece registrando sua primeira transação')).toBeVisible()
  await expect(page.getByText('Sem despesas neste mês.')).toBeVisible()
  await page.getByRole('link', { name: 'Adicionar transação' }).click()
  await expect(page.getByRole('heading', { name: 'Transações', level: 1 })).toBeVisible()

  await addTransaction(page, { type: 'Receita', description: 'Salário', amount: '4000' })
  await addTransaction(page, { type: 'Despesa', description: 'Mercado do mês', amount: '1000' })

  await openPage(page, 'Visão geral')
  await expect(page.getByText('Comece registrando sua primeira transação')).toHaveCount(0)

  // despesas por categoria: tudo em uma categoria = 100%, com o valor em texto (não só na barra)
  const categories = card(page, 'Despesas por categoria')
  await expect(categories).toContainText('1.000,00')
  await expect(categories).toContainText('100%')

  const recent = card(page, 'Últimas transações')
  await expect(recent).toContainText('Salário')
  await expect(recent).toContainText('Mercado do mês')

  // todo gráfico tem uma tabela equivalente
  await page.getByText('Ver dados em tabela').click()
  const currentMonthRow = page.getByRole('row').filter({ has: page.getByRole('rowheader') }).last()
  await expect(currentMonthRow).toContainText('4.000,00')
  await expect(currentMonthRow).toContainText('1.000,00')
  await expect(currentMonthRow).toContainText('3.000,00')
})

test('transações: erros por campo, nada se perde ao errar e o formulário já fica pronto para o próximo lançamento', async ({ page }) => {
  await openPage(page, 'Transações')
  const description = page.getByLabel('Descrição')
  await description.fill('x'.repeat(121))
  await page.getByLabel('Valor (R$)').fill('10.005')
  await page.getByLabel('Data').fill('')
  await page.getByRole('button', { name: 'Adicionar' }).click()

  await expect(page.getByText('Use no máximo 120 caracteres')).toBeVisible()
  await expect(page.getByText('Use no máximo 2 casas decimais')).toBeVisible()
  await expect(page.getByText('Informe uma data válida')).toBeVisible()
  await expect(description).toHaveValue('x'.repeat(121))
  await expect(description).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('alert')).toHaveCount(0) // erro do formulário não é "falha do servidor"

  await description.fill('Supermercado')
  await page.getByLabel('Valor (R$)').fill('10.50')
  await page.getByLabel('Data').fill(thisMonthDay())
  await page.getByLabel('Categoria').selectOption('Alimentação')
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByRole('listitem').getByText('Supermercado', { exact: true })).toBeVisible()

  // descrição e valor limpos e com foco; tipo, categoria e data mantidos para lançar vários seguidos
  await expect(description).toHaveValue('')
  await expect(description).toBeFocused()
  await expect(page.getByLabel('Valor (R$)')).toHaveValue('')
  await expect(page.getByLabel('Categoria')).toHaveValue('Alimentação')
  await expect(page.getByLabel('Data')).toHaveValue(thisMonthDay())
  await expect(page.getByRole('button', { name: 'Despesa', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Use no máximo 120 caracteres')).toHaveCount(0)
})

test('transações: navega entre meses e salta para o mês do lançamento novo', async ({ page }) => {
  await openPage(page, 'Transações')
  await page.getByLabel('Descrição').fill('Conta do mês passado')
  await page.getByLabel('Valor (R$)').fill('80')
  await page.getByLabel('Data').fill(lastMonthDay())
  await page.getByRole('button', { name: 'Adicionar' }).click()

  // a tela vai sozinha para o mês do lançamento: ele nunca "some" depois de salvar
  await expect(page.getByRole('listitem').getByText('Conta do mês passado')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mês atual' })).toBeVisible()

  await page.getByRole('button', { name: 'Mês atual' }).click()
  await expect(page.getByText('Nenhuma transação neste mês.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mês atual' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(page.getByRole('listitem').getByText('Conta do mês passado')).toBeVisible()
  await page.getByRole('button', { name: 'Próximo mês' }).click()
  await expect(page.getByText('Nenhuma transação neste mês.')).toBeVisible()
})

test('transações: busca (sem diferenciar acentos), filtro por tipo e exportação em CSV', async ({ page }) => {
  await openPage(page, 'Transações')
  await addTransaction(page, { type: 'Receita', description: 'Salário', amount: '3000' })
  await addTransaction(page, { type: 'Despesa', description: 'Mercado', amount: '200' })
  await addTransaction(page, { type: 'Despesa', description: '=SOMA(A1)', amount: '5.5' })

  const items = page.getByRole('listitem')
  await page.getByRole('button', { name: 'Receitas', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Receitas', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(items).toHaveCount(1)
  await expect(items.getByText('Salário', { exact: true })).toBeVisible()
  await expect(page.getByText('Mostrando 1 de 3 lançamentos')).toBeVisible()

  await page.getByRole('button', { name: 'Todas' }).click()
  const search = page.getByLabel('Buscar lançamentos')
  await search.fill('MERCADO')
  await expect(items).toHaveCount(1)
  await expect(items.getByText('Mercado', { exact: true })).toBeVisible()
  await search.fill('salario')
  await expect(items.getByText('Salário', { exact: true })).toBeVisible()
  await search.fill('zzz')
  await expect(page.getByText('Nenhum lançamento corresponde ao filtro.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Exportar CSV' })).toBeDisabled()
  await search.fill('')
  await expect(items).toHaveCount(3)

  // o CSV traz o mês inteiro: despesas negativas, números em pt-BR e fórmulas neutralizadas
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar CSV' }).click(),
  ])
  expect(download.suggestedFilename()).toBe(`transacoes-${format(new Date(), 'yyyy-MM')}.csv`)
  const csv = await readFile(await download.path(), 'utf8')
  expect(csv.charCodeAt(0)).toBe(0xfeff) // BOM: o Excel reconhece UTF-8 (acentos)
  expect(csv.slice(1)).toMatch(/^Data;Tipo;Categoria;Descrição;Valor;Moeda;Conta;Tags\r\n/)
  expect(csv).toMatch(/\d{2}\/\d{2}\/\d{4};Receita;[^;]+;Salário;3000;BRL;;\r\n/)
  expect(csv).toMatch(/;Despesa;[^;]+;Mercado;-200;BRL;;\r\n/)
  expect(csv).toMatch(/;Despesa;[^;]+;'=SOMA\(A1\);-5,5;BRL;;\r\n/)
})

test('teclado: "Pular para o conteúdo" move o foco e o título da aba acompanha a página', async ({ page }) => {
  await expect(page).toHaveTitle('Visão geral · FinDash')
  await openPage(page, 'Transações')
  await expect(page).toHaveTitle('Transações · FinDash')

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Transações', level: 1 })).toBeVisible()
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Pular para o conteúdo' })
  await expect(skip).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#conteudo')).toBeFocused()
})

test('notícias: sem internet mostra o aviso (não carrega para sempre) e se recupera ao reconectar', async ({ page, context }) => {
  await openPage(page, 'Notícias')
  await expect(page.getByText('Selic é mantida pelo Copom')).toBeVisible()

  await context.setOffline(true)
  await page.getByRole('button', { name: 'g1 Economia' }).click() // outra fonte = consulta nova, sem cache
  await expect(page.getByRole('alert')).toContainText('Você está sem conexão')

  await context.setOffline(false)
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByText('Selic é mantida pelo Copom')).toBeVisible()
})
