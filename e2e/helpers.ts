import { expect, type Page, type Route } from '@playwright/test'

export const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })

const FX: Record<string, { name: string; bid: string }> = {
  'USD-BRL': { name: 'Dólar Americano/Real Brasileiro', bid: '5.50' },
  'EUR-BRL': { name: 'Euro/Real Brasileiro', bid: '6.00' },
  'BTC-BRL': { name: 'Bitcoin/Real Brasileiro', bid: '300000' },
}

/** APIs externas simuladas para o teste ser determinístico. */
export async function mockExternalApis(page: Page, opts: { cdi?: number } = {}) {
  await page.route('https://api.bcb.gov.br/**', (r) => json(r, [{ data: '02/12/2026', valor: String(opts.cdi ?? 10) }]))
  // responde só os pares pedidos na URL (/json/last/USD-BRL,EUR-BRL), com cotações fixas
  await page.route('https://economia.awesomeapi.com.br/**', (r) => {
    const pairs = decodeURIComponent(new URL(r.request().url()).pathname.split('/').pop() ?? '').split(',')
    const body = Object.fromEntries(pairs.filter((p) => FX[p]).map((p) => [p.replace('-', ''), { code: p.split('-')[0], name: FX[p]!.name, bid: FX[p]!.bid, pctChange: '1.2' }]))
    return json(r, body)
  })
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
  await page.getByLabel('Nome').fill(name)
  await page.getByLabel('E-mail').fill(email)
  // exact: o botão "Mostrar senha" também contém a palavra
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByLabel(/^Li e aceito/).check()
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  return { email, password, name }
}

export async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
}

/**
 * Abre uma página pelo menu e espera o título dela. Enquanto a rota carrega, a página anterior continua na tela:
 * sem esta espera, um campo de mesmo nome (ex.: "Descrição") seria preenchido na página antiga e o texto sumiria.
 */
export async function openPage(page: Page, name: string) {
  // só o menu principal: outras partes da página podem ter links com o mesmo texto (ex.: "Planejamento" no painel)
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
}

export async function addTransaction(page: Page, t: { type: 'Receita' | 'Despesa'; description: string; amount: string }) {
  await page.getByRole('button', { name: t.type, exact: true }).click()
  await page.getByLabel('Descrição').fill(t.description)
  await page.getByLabel('Valor (R$)').fill(t.amount)
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByRole('listitem').getByText(t.description, { exact: true })).toBeVisible()
}

/** Registra uma operação na aba Carteira de Investimentos (compra, por padrão). */
export async function addInvestment(page: Page, v: { ticker: string; quantity: string; price: string; type?: string; kind?: 'Compra' | 'Venda'; date?: string; fees?: string }) {
  if (v.kind) await page.getByLabel('Operação').selectOption({ label: v.kind })
  await page.getByLabel('Ativo', { exact: true }).fill(v.ticker) // exact: "Aplicativo..." também contém "ativo"
  if (v.type) await page.getByLabel('Classe').selectOption({ label: v.type })
  await page.getByLabel('Quantidade').fill(v.quantity)
  await page.getByLabel(/^Preço \((R|US)\$\)$/).fill(v.price)
  if (v.date) await page.getByLabel('Data', { exact: true }).fill(v.date)
  if (v.fees) await page.getByLabel(/^Taxas/).fill(v.fees)
  await page.getByRole('button', { name: 'Adicionar' }).click()
}

/** O cartão (`<section>`) cujo título `h2` é exatamente `title`: escopo para ler/contar itens de uma área da página. */
export const card = (page: Page, title: string) =>
  page.getByRole('heading', { name: title, level: 2, exact: true }).locator('xpath=ancestor::section[1]')

/** Cadastra uma conta na página Contas (que precisa estar aberta). */
export async function addAccount(page: Page, a: { name: string; kind?: string; currency?: string; initialBalance?: string; closingDay?: string; dueDay?: string; creditLimit?: string }) {
  await page.getByLabel('Nome da conta').fill(a.name)
  if (a.kind) await page.getByLabel('Tipo de conta').selectOption({ label: a.kind })
  if (a.currency) await page.getByLabel('Moeda').selectOption({ label: a.currency })
  if (a.initialBalance) await page.getByLabel(/^Saldo inicial/).fill(a.initialBalance)
  if (a.closingDay) await page.getByLabel('Dia do fechamento').fill(a.closingDay)
  if (a.dueDay) await page.getByLabel('Dia do vencimento').fill(a.dueDay)
  if (a.creditLimit) await page.getByLabel(/^Limite do cartão/).fill(a.creditLimit)
  await page.getByRole('button', { name: 'Adicionar conta' }).click()
  await expect(page.getByLabel(`Saldo de ${a.name}`)).toBeVisible()
}
