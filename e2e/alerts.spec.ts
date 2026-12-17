import { expect, test, type Page } from '@playwright/test'
import { addDays, format } from 'date-fns'
import { addTransaction, mockExternalApis, openPage, signUp } from './helpers'

/** Notification falsa: registra o que o app mostraria e já vem com a permissão concedida ao pedir. */
const fakeNotifications = () => {
  const shown: { title: string; body?: string }[] = []
  class FakeNotification {
    static permission: NotificationPermission = 'default'
    static requestPermission = async () => { FakeNotification.permission = 'granted'; return 'granted' as const }
    constructor(title: string, options?: NotificationOptions) { shown.push({ title, body: options?.body }) }
  }
  Object.assign(window, { Notification: FakeNotification, shownNotifications: shown })
}
const shown = (page: Page) => page.evaluate(() => (window as unknown as { shownNotifications: { title: string; body?: string }[] }).shownNotifications)

const sidebar = (page: Page) => page.locator('aside')
const panel = (page: Page) => page.getByRole('dialog', { name: 'Alertas' })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(fakeNotifications)
  await mockExternalApis(page)
  await signUp(page)
})

test('central de alertas: orçamento estourado e conta recorrente, dispensar, trazer de volta e lembrete do navegador', async ({ page }) => {
  const bell = sidebar(page).getByRole('button', { name: /^Alertas/ })
  await expect(bell).toHaveAccessibleName('Alertas: nenhum')
  await bell.click()
  await expect(panel(page)).toBeVisible()
  await expect(panel(page)).toContainText('Nada pedindo atenção agora')
  await page.keyboard.press('Escape')
  await expect(panel(page)).toBeHidden()

  // orçamento de Moradia de R$ 1.000 com R$ 1.200 gastos no mês
  await openPage(page, 'Planejamento')
  await page.getByLabel('Categoria do orçamento').selectOption('Moradia')
  await page.getByLabel('Limite mensal (R$)').fill('1000')
  await page.getByRole('button', { name: 'Definir orçamento', exact: true }).click()
  await openPage(page, 'Transações')
  await addTransaction(page, { type: 'Despesa', description: 'Aluguel', amount: '1200' })

  // despesa recorrente que começa daqui a 2 dias
  const inTwoDays = addDays(new Date(), 2)
  await openPage(page, 'Recorrentes')
  await page.getByLabel('Descrição').fill('Internet')
  await page.getByLabel('Valor (R$)').fill('120')
  await page.getByLabel('Primeira data').fill(format(inTwoDays, 'yyyy-MM-dd'))
  await page.getByRole('button', { name: 'Adicionar recorrência' }).click()

  await expect(bell).toHaveAccessibleName('Alertas: 2')
  await bell.click()
  const items = panel(page).getByRole('list', { name: 'Alertas ativos' }).getByRole('listitem')
  await expect(items).toHaveCount(2)
  await expect(items.nth(0)).toContainText('Urgente · Orçamento')
  await expect(items.nth(0)).toContainText('Orçamento de Moradia estourado')
  await expect(items.nth(0)).toContainText(/R\$\s1\.200,00 de R\$\s1\.000,00 no mês \(R\$\s200,00 acima\)/)
  await expect(items.nth(1)).toContainText('Lembrete · Conta recorrente')
  await expect(items.nth(1)).toContainText('Internet em 2 dias')
  await expect(items.nth(1)).toContainText(format(inTwoDays, 'dd/MM/yyyy'))

  // dispensar some com o alerta (também depois de recarregar); "Mostrar de novo" traz de volta
  await panel(page).getByRole('button', { name: 'Dispensar: Internet em 2 dias' }).click()
  await expect(items).toHaveCount(1)
  await expect(bell).toHaveAccessibleName('Alertas: 1')
  await page.reload()
  await expect(bell).toHaveAccessibleName('Alertas: 1')
  await bell.click()
  await panel(page).getByRole('button', { name: 'Mostrar de novo' }).click()
  await expect(items).toHaveCount(2)

  // o link leva para onde resolver e fecha o painel
  await panel(page).getByRole('link', { name: 'Orçamento de Moradia estourado' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Planejamento' })).toBeVisible()
  await expect(panel(page)).toBeHidden()

  // lembretes: ao ativar, um aviso com o que é urgente (o lembrete de conta não entra); no máximo um por dia
  await bell.click()
  await panel(page).getByRole('button', { name: 'Ativar lembretes do navegador' }).click()
  await expect(panel(page)).toContainText('Lembretes do navegador ativos.')
  await expect.poll(() => shown(page)).toEqual([{ title: 'FinDash: 1 alerta', body: '• Orçamento de Moradia estourado' }])
  await page.reload()
  await expect(bell).toHaveAccessibleName('Alertas: 2')
  await page.waitForTimeout(500)
  expect(await shown(page)).toEqual([])
})

test('no celular o sino fica na barra do topo e o painel cabe na tela', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const bell = page.getByRole('banner').getByRole('button', { name: /^Alertas/ })
  await expect(bell).toBeVisible()
  await bell.click()
  await expect(panel(page)).toBeVisible()
  const box = await panel(page).boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(390)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
