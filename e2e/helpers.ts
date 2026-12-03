import { expect, type Page, type Route } from '@playwright/test'

export const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })

/** APIs externas simuladas para o teste ser determinístico. */
export async function mockExternalApis(page: Page, opts: { cdi?: number } = {}) {
  await page.route('https://api.bcb.gov.br/**', (r) => json(r, [{ data: '02/12/2026', valor: String(opts.cdi ?? 10) }]))
  await page.route('https://economia.awesomeapi.com.br/**', (r) =>
    json(r, { USDBRL: { code: 'USD', name: 'Dólar Americano/Real Brasileiro', bid: '5.50', pctChange: '1.2' } }))
  await page.route('https://api.rss2json.com/**', (r) =>
    json(r, { status: 'ok', items: [
      { title: 'Selic é mantida pelo Copom', link: 'https://exemplo.com/selic', pubDate: '2026-12-03 10:00:00', description: '<p>Decisão <b>unânime</b></p>' },
      { title: 'Link malicioso', link: 'javascript:alert(1)', pubDate: '2026-12-03 09:00:00', description: 'x' },
    ] }))
}

let counter = 0
export const uniqueEmail = () => `user${Date.now()}${counter++}@teste.com`

export async function signUp(page: Page, email = uniqueEmail(), password = 'Senha1234', name = 'Maria Teste') {
  await page.goto('/')
  await expect(page).toHaveURL(/\/login/)
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await page.getByPlaceholder('Nome').fill(name)
  await page.getByPlaceholder('E-mail').fill(email)
  await page.getByPlaceholder('Senha').fill(password)
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  return { email, password, name }
}

export async function addTransaction(page: Page, t: { type: 'Receita' | 'Despesa'; description: string; amount: string }) {
  await page.getByRole('button', { name: t.type, exact: true }).click()
  await page.getByLabel('Descrição').fill(t.description)
  await page.getByLabel('Valor (R$)').fill(t.amount)
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByRole('listitem').getByText(t.description, { exact: true })).toBeVisible()
}
