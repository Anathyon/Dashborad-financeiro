import { expect, test, type Page } from '@playwright/test'
import { addTransaction, mockExternalApis, openPage, signUp } from '../helpers'

/**
 * Regressão visual das telas principais, no claro e no escuro. Dia fixo e APIs simuladas deixam as telas iguais
 * a cada execução. As referências ficam em __screenshots__/{sistema}: gere de novo com
 * `npm run test:visual:update` depois de uma mudança visual intencional (e confira as imagens).
 */
const TODAY = new Date('2026-12-16T12:00:00-03:00')

async function prepare(page: Page, theme: 'light' | 'dark') {
  await page.clock.setFixedTime(TODAY)
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
  await mockExternalApis(page)
}

async function shot(page: Page, name: string) {
  // nada de "Carregando…" na captura: a referência precisa mostrar a tela pronta
  await expect(page.getByText(/^Carregando/)).toHaveCount(0)
  await expect(page).toHaveScreenshot(name, { fullPage: true, animations: 'disabled', caret: 'hide' })
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`tema ${theme === 'light' ? 'claro' : 'escuro'}`, () => {
    test.beforeEach(async ({ page }) => { await prepare(page, theme) })

    test('login', async ({ page }) => {
      await page.goto('/login')
      await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible()
      await shot(page, `login-${theme}.png`)
    })

    test('visão geral, transações e calculadoras com dados', async ({ page }) => {
      test.setTimeout(90_000)
      await signUp(page, `visual-${theme}-${Date.now()}@teste.com`, 'Senha1234', 'Maria Teste')
      await page.getByRole('button', { name: 'Agora não' }).click()
      await openPage(page, 'Transações')
      await addTransaction(page, { type: 'Receita', description: 'Salário', amount: '5000' })
      await addTransaction(page, { type: 'Despesa', description: 'Aluguel', amount: '1800' })
      await addTransaction(page, { type: 'Despesa', description: 'Mercado', amount: '650.40' })
      await shot(page, `transacoes-${theme}.png`)
      await openPage(page, 'Visão geral')
      await expect(page.getByRole('main').getByText('Mercado', { exact: true })).toBeVisible() // no menu também existe "Mercado"
      await shot(page, `visao-geral-${theme}.png`)
      await openPage(page, 'Calculadoras')
      await shot(page, `calculadoras-${theme}.png`)
    })
  })
}
