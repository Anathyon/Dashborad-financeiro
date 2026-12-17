import { expect, test, type Page } from '@playwright/test'
import { card, mockExternalApis, openPage, signUp } from './helpers'

const isDark = (page: Page) => page.evaluate(() => document.documentElement.classList.contains('dark'))
const background = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor)

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
})

test('tema escuro: escolha em Configurações, vale ao recarregar sem piscar e a impressão sai clara', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await signUp(page)
  await openPage(page, 'Configurações')
  const appearance = card(page, 'Aparência')
  const theme = appearance.getByRole('group', { name: 'Tema' })
  await expect(theme.getByRole('button', { name: 'Do sistema' })).toHaveAttribute('aria-pressed', 'true')
  expect(await isDark(page)).toBe(false)
  expect(await background(page, 'aside')).toBe('rgb(255, 255, 255)')

  await theme.getByRole('button', { name: 'Escuro' }).click()
  await expect(theme.getByRole('button', { name: 'Escuro' })).toHaveAttribute('aria-pressed', 'true')
  expect(await isDark(page)).toBe(true)
  expect(await background(page, 'aside')).toBe('rgb(17, 26, 46)') // #111a2e
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#111a2e')

  // Sem o app (main.tsx bloqueado), só o theme-init.js do <head> roda: a página já nasce escura.
  // (No build de produção o CSS vem num <link> no <head>, então o fundo também já sai escuro.)
  await page.route('**/src/main.tsx*', (r) => r.abort())
  await page.reload()
  await expect(page.locator('#root')).toBeEmpty() // o app de fato não rodou
  expect(await isDark(page)).toBe(true)
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#111a2e')
  await page.unroute('**/src/main.tsx*')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Configurações' })).toBeVisible()
  await expect(card(page, 'Aparência').getByRole('button', { name: 'Escuro' })).toHaveAttribute('aria-pressed', 'true')

  // Impressão / PDF: cores do tema claro mesmo com o escuro ativo.
  await page.emulateMedia({ media: 'print' })
  expect(await background(page, 'section.rounded-xl')).toBe('rgb(255, 255, 255)')
  await page.emulateMedia({ media: 'screen' })
  expect(await background(page, 'section.rounded-xl')).toBe('rgb(17, 26, 46)')

  // Atalho no menu lateral alterna direto entre claro e escuro.
  await page.getByRole('button', { name: 'Usar tema claro' }).click()
  expect(await isDark(page)).toBe(false)
  await expect(card(page, 'Aparência').getByRole('button', { name: 'Claro' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Usar tema escuro' }).click()
  expect(await isDark(page)).toBe(true)
})

test('"Do sistema" acompanha a preferência do aparelho ao vivo, inclusive na tela de login', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/login')
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible()
  expect(await isDark(page)).toBe(true)
  expect(await background(page, 'form')).toBe('rgb(17, 26, 46)')

  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(() => isDark(page)).toBe(false)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => isDark(page)).toBe(true)
})
