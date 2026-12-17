import { expect, test } from '@playwright/test'
import { addDays, addMonths, format, subDays, subMonths } from 'date-fns'
import { mockExternalApis, openPage, signUp } from './helpers'

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  page.on('dialog', (d) => d.accept())
  await signUp(page)
})

const iso = (d: Date) => format(d, 'yyyy-MM-dd')
const br = (d: Date) => format(d, 'dd/MM/yyyy')

test('recorrência mensal: cria os lançamentos atrasados, não duplica, não recria o que foi apagado, pausa e exclui', async ({ page }) => {
  const start = subMonths(new Date(), 2)
  await openPage(page, 'Recorrentes')
  await expect(page.getByText('Nenhuma recorrência ainda')).toBeVisible()

  await page.getByLabel('Descrição').fill('Aluguel')
  await page.getByLabel('Valor (R$)').fill('1500')
  await page.getByLabel('Primeira data').fill(iso(start))
  await page.getByRole('button', { name: 'Adicionar recorrência' }).click()

  const rule = page.getByRole('listitem').filter({ hasText: 'Aluguel' })
  await expect(rule).toContainText('Todo mês')
  await expect(rule).toContainText(`Próximo lançamento em ${br(addMonths(start, 3))}`)
  await expect(page.getByText('Despesas fixas por mês', { exact: true }).locator('xpath=following-sibling::p[1]')).toHaveText('R$ 1.500,00')

  // as 3 ocorrências (2 meses atrás, mês passado e hoje) viraram lançamentos, uma em cada mês
  await openPage(page, 'Transações')
  const aluguel = page.getByRole('listitem').filter({ hasText: 'Aluguel' })
  await expect(aluguel).toHaveCount(1)
  await expect(aluguel).toContainText('recorrente')
  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(aluguel).toHaveCount(1)
  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(aluguel).toHaveCount(1)
  await expect(page.getByText('Despesas', { exact: true }).locator('xpath=following-sibling::p[1]')).toHaveText('R$ 1.500,00')

  // recarregar não duplica nada
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Transações', level: 1 })).toBeVisible()
  await expect(aluguel).toHaveCount(1)

  // o que o usuário apaga não volta na próxima abertura
  await aluguel.getByRole('button', { name: 'Excluir Aluguel' }).click()
  await expect(page.getByText('Nenhuma transação neste mês.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Transações', level: 1 })).toBeVisible()
  await expect(page.getByText('Nenhuma transação neste mês.')).toBeVisible()

  // pausar e retomar; editar mantém a data de início travada (a recorrência já lançou)
  await openPage(page, 'Recorrentes')
  await page.getByRole('button', { name: 'Pausar recorrência Aluguel' }).click()
  await expect(rule).toContainText('Pausada')
  await expect(page.getByText('Despesas fixas por mês', { exact: true }).locator('xpath=following-sibling::p[1]')).toHaveText('R$ 0,00')
  await page.getByRole('button', { name: 'Retomar recorrência Aluguel' }).click()
  await expect(rule).toContainText('Próximo lançamento em')
  await page.getByRole('button', { name: 'Editar recorrência Aluguel' }).click()
  await expect(page.getByLabel('Primeira data')).toBeDisabled()
  await page.getByLabel('Valor (R$)').fill('1600')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(rule.getByText('− R$ 1.600,00')).toBeVisible()

  // excluir a recorrência não apaga o histórico que ela já criou
  await page.getByRole('button', { name: 'Excluir recorrência Aluguel' }).click()
  await expect(page.getByText('Nenhuma recorrência ainda')).toBeVisible()
  await openPage(page, 'Transações')
  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(aluguel).toHaveCount(1)
})

test('recorrência semanal com data final cria só as ocorrências até o fim e fica encerrada', async ({ page }) => {
  const today = new Date()
  await openPage(page, 'Recorrentes')
  await page.getByRole('button', { name: 'Receita', exact: true }).click()
  await page.getByLabel('Descrição').fill('Aula particular')
  await page.getByLabel('Valor (R$)').fill('80')
  await page.getByLabel('Frequência').selectOption('weekly')
  await page.getByLabel('Primeira data').fill(iso(subDays(today, 14)))
  await page.getByLabel('Termina em (opcional)').fill(iso(subDays(today, 7)))
  await page.getByRole('button', { name: 'Adicionar recorrência' }).click()

  const rule = page.getByRole('listitem').filter({ hasText: 'Aula particular' })
  await expect(rule).toContainText('Toda semana')
  await expect(rule).toContainText(`Encerrada em ${br(subDays(today, 7))}`)
  await expect(page.getByText('Receitas fixas por mês', { exact: true }).locator('xpath=following-sibling::p[1]')).toHaveText('R$ 0,00') // encerrada não conta

  // duas ocorrências (14 e 7 dias atrás), nenhuma depois do fim; as do mês atual aparecem na lista de Transações
  await openPage(page, 'Transações')
  const thisMonth = [14, 7].filter((n) => format(subDays(today, n), 'yyyy-MM') === format(today, 'yyyy-MM')).length
  await expect(page.getByRole('listitem').filter({ hasText: 'Aula particular' })).toHaveCount(thisMonth)
})

test('validação da recorrência: valor vazio e fim antes do início', async ({ page }) => {
  await openPage(page, 'Recorrentes')
  await page.getByLabel('Descrição').fill('Seguro')
  await page.getByRole('button', { name: 'Adicionar recorrência' }).click()
  await expect(page.getByText('Informe o valor')).toBeVisible()

  await page.getByLabel('Valor (R$)').fill('90')
  await page.getByLabel('Primeira data').fill(iso(addDays(new Date(), 30)))
  await page.getByLabel('Termina em (opcional)').fill(iso(new Date()))
  await page.getByRole('button', { name: 'Adicionar recorrência' }).click()
  await expect(page.getByText('O fim não pode ser antes do início')).toBeVisible()
  await expect(page.getByText('Nenhuma recorrência ainda')).toBeVisible()
})

test('compra parcelada: divide o total em centavos exatos, uma parcela por mês, e permite excluir todas', async ({ page }) => {
  await openPage(page, 'Transações')
  await page.getByLabel('Descrição').fill('Notebook')
  await page.getByLabel('Valor (R$)').fill('100')
  const parcelas = page.getByLabel('Parcelas', { exact: true })
  await parcelas.fill('3')
  await expect(page.getByText('3 parcelas de R$ 33,33 (a primeira de R$ 33,34), uma por mês')).toBeVisible()

  // valor pequeno demais para tantas parcelas
  await page.getByLabel('Valor (R$)').fill('0.02')
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByText('O valor é pequeno demais para tantas parcelas')).toBeVisible()
  await page.getByLabel('Valor (R$)').fill('100')
  await page.getByRole('button', { name: 'Adicionar' }).click()

  const parcela = (n: number) => page.getByRole('listitem').filter({ hasText: `Notebook (${n}/3)` })
  await expect(parcela(1)).toContainText('− R$ 33,34')
  // regressão: o número de parcelas não passa para o próximo lançamento
  await expect(parcelas).toHaveValue('')
  await expect(parcela(2)).toHaveCount(0) // a 2ª fica no mês seguinte
  await page.getByRole('button', { name: 'Próximo mês' }).click()
  await expect(parcela(2)).toContainText('− R$ 33,33')
  await page.getByRole('button', { name: 'Próximo mês' }).click()
  await expect(parcela(3)).toContainText('− R$ 33,33')

  // editar uma parcela mexe só nela (e o campo Parcelas some na edição)
  await page.getByRole('button', { name: 'Editar Notebook (3/3)' }).click()
  await expect(page.getByLabel('Parcelas', { exact: true })).toHaveCount(0)
  await page.getByLabel('Valor (R$)').fill('40')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(parcela(3)).toContainText('− R$ 40,00')

  // excluir uma só, depois todas
  await page.getByRole('button', { name: 'Excluir Notebook (3/3)' }).click()
  await expect(parcela(3)).toHaveCount(0)
  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(parcela(2)).toHaveCount(1)
  await page.getByRole('button', { name: 'Excluir todas as parcelas de Notebook' }).click()
  await expect(page.getByText('Nenhuma transação neste mês.')).toBeVisible()
  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(parcela(1)).toHaveCount(0)

  // receita não parcela
  await page.getByRole('button', { name: 'Receita', exact: true }).click()
  await expect(page.getByLabel('Parcelas', { exact: true })).toHaveCount(0)
})
