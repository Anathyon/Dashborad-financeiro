import { expect, test, type Page } from '@playwright/test'
import { addMonths, format } from 'date-fns'
import { addAccount, mockExternalApis, openPage, signUp } from './helpers'

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  page.on('dialog', (d) => d.accept())
  await signUp(page)
})

/** Registra uma despesa de uma categoria (a página Transações precisa estar aberta). */
async function spend(page: Page, description: string, amount: string, category: string) {
  await page.getByLabel('Descrição').fill(description)
  await page.getByLabel('Valor (R$)').fill(amount)
  await page.getByLabel('Categoria', { exact: true }).selectOption(category)
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: description })).toBeVisible()
}

const bar = (page: Page, name: string) => page.getByRole('progressbar', { name })

test('orçamentos: limite por categoria, barra, avisos em 80% e 100%, edição, exclusão e resumo na visão geral', async ({ page }) => {
  await openPage(page, 'Transações')
  await spend(page, 'Mercado', '500', 'Alimentação')
  await spend(page, 'Cinema', '90', 'Lazer')
  await spend(page, 'Uber', '40', 'Transporte')

  await openPage(page, 'Planejamento')
  await expect(page.getByText('Nenhum orçamento ainda')).toBeVisible()
  const sem = page.getByRole('heading', { name: 'Gastos sem orçamento neste mês' }).locator('xpath=..')
  // do maior gasto para o menor
  // (\s: o Intl separa "R$" do número com um espaço não separável)
  await expect(sem.getByRole('listitem')).toHaveText([/^Alimentação · R\$\s500,00/, /^Lazer · R\$\s90,00/, /^Transporte · R\$\s40,00/])

  // limite de R$ 1.000: 50% usado, tudo certo
  await page.getByLabel('Categoria do orçamento').selectOption('Alimentação')
  await page.getByLabel('Limite mensal (R$)').fill('1000')
  await page.getByRole('button', { name: 'Definir orçamento', exact: true }).click()
  const row = page.getByRole('list', { name: 'Orçamentos do mês' }).getByRole('listitem').filter({ hasText: 'Alimentação' })
  await expect(row).toContainText('R$ 500,00 de R$ 1.000,00')
  await expect(row).toContainText('(50%)')
  await expect(row).toContainText('Restam R$ 500,00')
  await expect(bar(page, 'Orçamento de Alimentação')).toHaveAttribute('aria-valuenow', '50')
  // a categoria sai da lista de "sem orçamento" e não pode ser orçada duas vezes
  await expect(page.getByLabel('Categoria do orçamento').getByRole('option', { name: 'Alimentação' })).toHaveCount(0)

  // baixar o limite para R$ 600 passa dos 80%: aviso de atenção
  await page.getByRole('button', { name: 'Editar orçamento de Alimentação' }).click()
  await expect(page.getByLabel('Categoria do orçamento')).toHaveValue('Alimentação')
  await page.getByLabel('Limite mensal (R$)').fill('600')
  await page.getByRole('button', { name: 'Salvar limite' }).click()
  await expect(row).toContainText('Atenção: restam R$ 100,00')
  await expect(row).toContainText('(83%)')

  // limite rápido a partir de "sem orçamento"
  await page.getByRole('button', { name: 'Definir orçamento para Lazer' }).click()
  await expect(page.getByLabel('Categoria do orçamento')).toHaveValue('Lazer')
  await page.getByLabel('Limite mensal (R$)').fill('100')
  await page.getByRole('button', { name: 'Definir orçamento', exact: true }).click()
  await expect(page.getByRole('list', { name: 'Orçamentos do mês' }).getByRole('listitem').filter({ hasText: 'Lazer' })).toContainText('Atenção: restam R$ 10,00')

  // estourar: mais R$ 150 em Alimentação passa do limite de R$ 600
  await openPage(page, 'Transações')
  await spend(page, 'Feira', '150', 'Alimentação')
  await openPage(page, 'Planejamento')
  await expect(row).toContainText('Estourou em R$ 50,00')
  await expect(bar(page, 'Orçamento de Alimentação')).toHaveAttribute('aria-valuenow', '100')

  // a visão geral resume e avisa
  await openPage(page, 'Visão geral')
  const summary = page.getByRole('heading', { name: 'Orçamento do mês', level: 2 }).locator('xpath=ancestor::section[1]')
  await expect(summary.getByRole('status')).toHaveText('2 categorias passaram de 80% do limite')
  await expect(summary.getByText('Estourou em R$ 50,00')).toBeVisible()

  // outro mês não tem gastos: tudo livre
  await openPage(page, 'Planejamento')
  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(row).toContainText('Restam R$ 600,00')
  await expect(page.getByText('Gastos sem orçamento neste mês')).toHaveCount(0)

  await page.getByRole('button', { name: 'Excluir orçamento de Alimentação' }).click()
  await expect(row).toHaveCount(0)
})

test('metas: progresso, aporte necessário, ligação com a calculadora, conta vinculada e meta atingida', async ({ page }) => {
  const prazo = format(addMonths(new Date(), 12), 'yyyy-MM-dd')
  await openPage(page, 'Planejamento')
  await expect(page.getByText('Nenhuma meta ainda')).toBeVisible()

  await page.getByLabel('Nome da meta').fill('Viagem')
  await page.getByLabel('Valor da meta (R$)').fill('12000')
  await page.getByLabel('Prazo (opcional)').fill(prazo)
  await page.getByLabel('Já guardado (R$)').fill('3000')
  await page.getByRole('button', { name: 'Criar meta' }).click()

  const goal = page.getByRole('list', { name: 'Suas metas' }).getByRole('listitem').filter({ hasText: 'Viagem' })
  await expect(goal).toContainText('R$ 3.000,00 de R$ 12.000,00')
  await expect(goal).toContainText('(25%)')
  await expect(goal).toContainText('Faltam R$ 9.000,00')
  await expect(goal).toContainText('(12 meses)')
  await expect(goal).toContainText('Aporte necessário: R$ 750,00 por mês')

  // a calculadora de juros compostos abre já preenchida e chega exatamente na meta
  await goal.getByRole('link', { name: 'Simular nas calculadoras' }).click()
  await expect(page).toHaveURL(/\/calculadoras\?aba=compound&inicial=3000&mensal=750&taxa=0&anos=1$/)
  await expect(page.getByLabel('Valor inicial')).toHaveValue('3000')
  await expect(page.getByLabel('Aporte mensal')).toHaveValue('750')
  await expect(page.getByLabel('Período')).toHaveValue('1')
  await expect(page.getByText('Valor final', { exact: true }).locator('xpath=following-sibling::p[1]')).toHaveText('R$ 12.000,00')

  // e o caminho de volta: transformar a simulação em meta
  await page.getByLabel('Aporte mensal').fill('1000')
  await page.getByRole('button', { name: 'Transformar em meta' }).click()
  await expect(page.getByRole('status')).toContainText('Meta criada')
  await page.getByRole('link', { name: 'Ver no Planejamento' }).click()
  await expect(page.getByRole('heading', { name: 'Planejamento', level: 1 })).toBeVisible()
  const sim = page.getByRole('list', { name: 'Suas metas' }).getByRole('listitem').filter({ hasText: 'Meta de R$' })
  await expect(sim).toContainText('R$ 3.000,00 de R$ 15.000,00') // 3.000 + 12 × 1.000 sem rendimento
  await expect(sim).toContainText('Aporte necessário: R$ 1.000,00 por mês')

  // meta ligada a uma conta: o saldo da conta é o progresso (e "Já guardado" some)
  await openPage(page, 'Contas')
  await addAccount(page, { name: 'Reserva', kind: 'Poupança', initialBalance: '6000' })
  await openPage(page, 'Planejamento')
  await page.getByRole('button', { name: 'Editar meta Viagem' }).click()
  await page.getByLabel('Conta da meta').selectOption({ label: 'Reserva' })
  await expect(page.getByLabel('Já guardado (R$)')).toHaveCount(0)
  await page.getByRole('button', { name: 'Salvar meta' }).click()
  await expect(goal).toContainText('R$ 6.000,00 de R$ 12.000,00')
  await expect(goal).toContainText('Aporte necessário: R$ 500,00 por mês')

  // meta atingida: o saldo da conta cobre o valor
  await page.getByRole('button', { name: 'Editar meta Viagem' }).click()
  await page.getByLabel('Valor da meta (R$)').fill('5000')
  await page.getByRole('button', { name: 'Salvar meta' }).click()
  await expect(goal).toContainText('Meta atingida')
  await expect(goal.getByRole('link', { name: 'Simular nas calculadoras' })).toHaveCount(0)

  // a visão geral mostra as metas
  await openPage(page, 'Visão geral')
  await expect(page.getByRole('list', { name: 'Progresso das metas' }).getByRole('listitem').filter({ hasText: 'Viagem' })).toContainText('Meta atingida')

  await openPage(page, 'Planejamento')
  await page.getByRole('button', { name: 'Excluir meta Viagem' }).click()
  await expect(goal).toHaveCount(0)
})

test('validação: orçamento sem categoria/limite e meta sem nome/valor', async ({ page }) => {
  await openPage(page, 'Planejamento')
  await page.getByRole('button', { name: 'Definir orçamento', exact: true }).click()
  await expect(page.getByText('Escolha uma categoria')).toBeVisible()
  await expect(page.getByText('Informe o limite')).toBeVisible()
  await page.getByRole('button', { name: 'Criar meta' }).click()
  await expect(page.getByText('Dê um nome à meta (mínimo 2 caracteres)')).toBeVisible()
  await expect(page.getByText('Informe o valor da meta')).toBeVisible()
  await expect(page.getByText('Nenhum orçamento ainda')).toBeVisible()
  await expect(page.getByText('Nenhuma meta ainda')).toBeVisible()
})
