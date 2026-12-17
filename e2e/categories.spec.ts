import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { addTransaction, mockExternalApis, openPage, signUp } from './helpers'

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  page.on('dialog', (d) => d.accept())
  await signUp(page)
})

test('categorias próprias: criar, recusar repetidas, usar nos lançamentos, arquivar e excluir', async ({ page }) => {
  await openPage(page, 'Configurações')
  const name = page.getByLabel('Nome da categoria')
  const add = page.getByRole('button', { name: 'Adicionar categoria' })
  const expenses = page.getByRole('list', { name: 'Suas categorias de despesas' })

  await name.fill('Pets')
  await add.click()
  await expect(expenses.getByText('Pets')).toBeVisible()
  await expect(name).toHaveValue('')
  await expect(name).toBeFocused() // pronto para a próxima

  // repetida (sem diferenciar maiúsculas) e igual a uma padrão (sem diferenciar acentos)
  await name.fill('pets')
  await add.click()
  await expect(page.getByText('Você já tem uma categoria com esse nome')).toBeVisible()
  await name.fill('alimentacao')
  await add.click()
  await expect(page.getByText('Essa já é uma categoria padrão')).toBeVisible()
  await name.fill('a')
  await add.click()
  await expect(page.getByText('Dê um nome com pelo menos 2 caracteres')).toBeVisible()

  await name.fill('Bônus')
  await page.getByLabel('Tipo da categoria').selectOption('income')
  await add.click()
  await expect(page.getByRole('list', { name: 'Suas categorias de receitas' }).getByText('Bônus')).toBeVisible()

  // as novas aparecem nos lançamentos: despesa só vê as de despesa, e "Outros" continua por último
  await openPage(page, 'Transações')
  const category = page.getByLabel('Categoria', { exact: true })
  await expect(category.getByRole('option', { name: 'Pets' })).toHaveCount(1)
  await expect(category.getByRole('option', { name: 'Bônus' })).toHaveCount(0)
  await expect(category.locator('option').last()).toHaveText('Outros')
  await page.getByRole('button', { name: 'Receita', exact: true }).click()
  await expect(category.getByRole('option', { name: 'Bônus' })).toHaveCount(1)
  await expect(category.getByRole('option', { name: 'Pets' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Despesa', exact: true }).click()

  await page.getByLabel('Descrição').fill('Ração')
  await page.getByLabel('Valor (R$)').fill('80')
  await category.selectOption('Pets')
  await page.getByRole('button', { name: 'Adicionar' }).click()
  const item = page.getByRole('listitem').filter({ hasText: 'Ração' })
  await expect(item).toContainText('Pets')

  // arquivar tira a categoria da escolha em novos lançamentos, mas o lançamento antigo e a edição dele a mantêm
  await openPage(page, 'Configurações')
  await page.getByRole('button', { name: 'Arquivar categoria Pets' }).click()
  await expect(expenses.getByText('arquivada')).toBeVisible()
  await openPage(page, 'Transações')
  await expect(category.getByRole('option', { name: 'Pets' })).toHaveCount(0)
  await expect(item).toContainText('Pets')
  await page.getByRole('button', { name: 'Editar Ração' }).click()
  await expect(category).toHaveValue('Pets')
  await page.getByRole('button', { name: 'Cancelar' }).click()

  // reativar devolve a opção; excluir remove a categoria mas não mexe nos lançamentos
  await openPage(page, 'Configurações')
  await page.getByRole('button', { name: 'Reativar categoria Pets' }).click()
  await expect(expenses.getByText('arquivada')).toHaveCount(0)
  await page.getByRole('button', { name: 'Excluir categoria Pets' }).click()
  await expect(page.getByText('Nenhuma categoria sua ainda.')).toBeVisible()
  await openPage(page, 'Transações')
  await expect(item).toContainText('Pets')
})

test('tags: digitar, filtrar, buscar, editar e exportar', async ({ page }) => {
  await openPage(page, 'Transações')
  const tags = page.getByLabel('Tags (opcional)')
  const items = page.getByRole('listitem')

  await page.getByLabel('Descrição').fill('Hotel')
  await page.getByLabel('Valor (R$)').fill('900')
  await tags.fill('Viagem, casa') // vírgula confirma cada tag; maiúsculas viram minúsculas
  await expect(page.getByRole('button', { name: 'Remover tag viagem' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Remover tag casa' })).toBeVisible()
  await tags.pressSequentially('Reembolsável')
  await tags.press('Enter') // com texto digitado, Enter confirma a tag e NÃO envia o formulário
  await expect(page.getByRole('button', { name: 'Remover tag reembolsável' })).toBeVisible()
  await expect(items.filter({ hasText: 'Hotel' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Adicionar' }).click()
  const hotel = items.filter({ hasText: 'Hotel' })
  await expect(hotel.getByRole('button', { name: 'Filtrar pela tag viagem' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Remover tag/ })).toHaveCount(0) // o formulário recomeça limpo

  // a tag digitada sem confirmar vale ao clicar em Adicionar (o campo perde o foco e confirma)
  await page.getByLabel('Descrição').fill('Almoço')
  await page.getByLabel('Valor (R$)').fill('40')
  await tags.pressSequentially('trabalho')
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(items.filter({ hasText: 'Almoço' }).getByRole('button', { name: 'Filtrar pela tag trabalho' })).toBeVisible()
  await addTransaction(page, { type: 'Despesa', description: 'Café', amount: '8' })

  // filtro por tag (select ou clique na etiqueta) e busca pelo texto da tag
  await page.getByLabel('Filtrar por tag').selectOption('viagem')
  await expect(items.filter({ hasText: /Hotel|Almoço|Café/ })).toHaveCount(1)
  await expect(page.getByText('Mostrando 1 de 3 lançamentos')).toBeVisible()
  await page.getByLabel('Filtrar por tag').selectOption('')
  await expect(items.filter({ hasText: /Hotel|Almoço|Café/ })).toHaveCount(3)
  await items.filter({ hasText: 'Almoço' }).getByRole('button', { name: 'Filtrar pela tag trabalho' }).click()
  await expect(page.getByLabel('Filtrar por tag')).toHaveValue('trabalho')
  await expect(items.filter({ hasText: /Hotel|Almoço|Café/ })).toHaveCount(1)
  await page.getByLabel('Filtrar por tag').selectOption('')
  await page.getByLabel('Buscar lançamentos').fill('reembols')
  await expect(items.filter({ hasText: /Hotel|Almoço|Café/ })).toHaveCount(1)
  await expect(items.filter({ hasText: 'Hotel' })).toHaveCount(1)
  await page.getByLabel('Buscar lançamentos').fill('')

  // editar: as tags aparecem no formulário, uma sai e o documento é atualizado (e apagar todas remove o campo)
  await page.getByRole('button', { name: 'Editar Hotel' }).click()
  await expect(page.getByRole('button', { name: 'Remover tag casa' })).toBeVisible()
  await page.getByRole('button', { name: 'Remover tag casa' }).click()
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(hotel.getByRole('button', { name: 'Filtrar pela tag casa' })).toHaveCount(0)
  await expect(hotel.getByRole('button', { name: 'Filtrar pela tag viagem' })).toBeVisible()
  await page.getByRole('button', { name: 'Editar Almoço' }).click()
  await page.getByRole('button', { name: 'Remover tag trabalho' }).click()
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(items.filter({ hasText: 'Almoço' }).getByRole('button', { name: /^Filtrar pela tag/ })).toHaveCount(0)

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click()])
  const csv = await readFile(await download.path(), 'utf8')
  expect(csv).toMatch(/Conta;Tags\r\n/)
  expect(csv).toMatch(/;Hotel;-900;BRL;;viagem, reembolsável\r\n/)
  expect(csv).toMatch(/;Almoço;-40;BRL;;\r\n/)
})
