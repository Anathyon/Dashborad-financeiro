import { expect, test, type Page } from '@playwright/test'
import { card, mockExternalApis, openPage, signUp } from './helpers'

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  page.on('dialog', (d) => d.accept())
  await signUp(page)
})

const pad = (n: number) => String(n).padStart(2, '0')
const now = new Date()
const Y = now.getFullYear()
const M = now.getMonth() + 1
const prev = M === 1 ? { y: Y - 1, m: 12 } : { y: Y, m: M - 1 }
/** dia 10 do mês, no formato da planilha (dd/mm/aaaa) */
const day10 = (y: number, m: number) => `10/${pad(m)}/${y}`
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** Cria os lançamentos pela importação de CSV (bem mais rápido que digitar um por um). */
async function importCsv(page: Page, name: string, csv: string, count: number) {
  await page.goto('/importar')
  await expect(page.getByRole('heading', { level: 1, name: 'Importar extrato' })).toBeVisible()
  await page.getByLabel('Arquivo (OFX ou CSV)').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') })
  await page.getByRole('button', { name: /^Importar \d+ lançamentos?$/ }).click()
  await expect(page.getByText(`${count} lançamentos importados.`)).toBeVisible()
}

/** Valor de um StatCard pelo rótulo exato. */
const stat = (page: Page, label: string) => page.locator('p', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::p[1]')

test('relatório: período, comparações, tags, mês a mês, CSV e versão para PDF', async ({ page }) => {
  await importCsv(page, 'historico.csv', [
    'Data;Tipo;Categoria;Descrição;Valor;Tags',
    `${day10(Y, M)};Receita;Salário;Salário;5000,00;`,
    `${day10(Y, M)};Despesa;Moradia;Aluguel;-1500,00;`,
    `${day10(Y, M)};Despesa;Alimentação;Mercado;-600,00;`,
    `${day10(Y, M)};Despesa;Transporte;Passagem aérea;-900,00;viagem`,
    `${day10(Y, M)};Despesa;Lazer;Hotel;-400,00;viagem, ferias`,
    `${day10(prev.y, prev.m)};Receita;Salário;Salário;5000,00;`,
    `${day10(prev.y, prev.m)};Despesa;Moradia;Aluguel;-1500,00;`,
    `${day10(prev.y, prev.m)};Despesa;Alimentação;Mercado;-400,00;`,
    `${day10(Y - 1, M)};Despesa;Moradia;Aluguel;-1200,00;`,
    `${day10(Y - 1, M)};Despesa;Alimentação;Mercado;-300,00;`,
  ].join('\n'), 10)

  await openPage(page, 'Relatórios')
  await expect(page.getByRole('button', { name: 'Resumo financeiro' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('Período do relatório')).toHaveValue('month')

  // este mês: 5000 de receita, 3400 de despesa (contra 1900 no mês anterior)
  await expect(stat(page, 'Receitas')).toHaveText(/R\$\s5\.000,00/)
  await expect(stat(page, 'Despesas')).toHaveText(/R\$\s3\.400,00/)
  await expect(stat(page, 'Saldo do período')).toHaveText(/R\$\s1\.600,00/)
  await expect(stat(page, 'Taxa de poupança')).toHaveText('32,0%')
  await expect(page.getByText(/\+78,9% vs/)).toBeVisible()

  const expenses = card(page, 'Despesas por categoria')
  const row = (name: string) => expenses.getByRole('row').filter({ hasText: name })
  await expect(row('Moradia')).toContainText('44,1%')
  await expect(row('Moradia')).toContainText('estável') // 1500 × 1500 no mês anterior
  await expect(row('Moradia')).toContainText('+25%') // 1500 × 1200 um ano antes
  await expect(row('Transporte')).toContainText('novo')
  await expect(row('Alimentação')).toContainText('+50%')
  await expect(row('Alimentação')).toContainText('+100%')
  await expect(expenses.getByRole('row').filter({ hasText: /^Total/ })).toContainText(/R\$\s3\.400,00/)

  await expect(card(page, 'Gastos por tag').getByRole('row').filter({ hasText: '#viagem' })).toContainText(/2\s*R\$\s1\.300,00/)
  await expect(page.getByRole('list', { name: 'Maiores despesas do período' }).getByRole('listitem').first()).toContainText('Aluguel')

  const yoy = card(page, `Mês a mês: ${Y} × ${Y - 1}`).getByRole('row').filter({ hasText: new RegExp(`^${MONTHS[M - 1]}`) })
  await expect(yoy).toContainText(/R\$\s3\.400,00/)
  await expect(yoy).toContainText(/R\$\s1\.500,00/)
  await expect(yoy).toContainText('+127%')

  // últimos 3 meses: soma o mês anterior e mostra o gráfico mês a mês
  await page.getByLabel('Período do relatório').selectOption('3m')
  await expect(stat(page, 'Receitas')).toHaveText(/R\$\s10\.000,00/)
  await expect(stat(page, 'Despesas')).toHaveText(/R\$\s5\.300,00/)
  await expect(page.getByRole('heading', { name: 'Receitas e despesas por mês' })).toBeVisible()

  // período personalizado desde o mesmo mês do ano passado: entra tudo; fica na URL
  await page.getByLabel('Período do relatório').selectOption('custom')
  await page.getByLabel('De', { exact: true }).fill(`${Y - 1}-${pad(M)}-01`)
  await expect(stat(page, 'Despesas')).toHaveText(/R\$\s6\.800,00/)
  await expect(page).toHaveURL(/periodo=custom/)
  await page.reload()
  await expect(stat(page, 'Despesas')).toHaveText(/R\$\s6\.800,00/)

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click()])
  expect(download.suggestedFilename()).toBe(`relatorio-${Y - 1}-${pad(M)}-01_a_${Y}-${pad(M)}-${pad(new Date(Y, M, 0).getDate())}.csv`)

  // "Salvar em PDF" abre a impressão do navegador
  await page.evaluate(() => { (window as unknown as { printed: number }).printed = 0; window.print = () => { (window as unknown as { printed: number }).printed++ } })
  await page.getByRole('button', { name: 'Salvar em PDF' }).click()
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1)

  // na impressão: sem menu nem botões, com cabeçalho do relatório
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByText('FinDash · Relatório financeiro')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Salvar em PDF' })).toBeHidden()
  await page.emulateMedia({ media: 'screen' })
  await expect(page.getByText('FinDash · Relatório financeiro')).toBeHidden()

  await page.getByRole('button', { name: 'Fontes dos ativos' }).click()
  await expect(page.getByText('Cadastre investimentos para ver os links de acompanhamento dos seus ativos.')).toBeVisible()
})

test('transações: histórico em páginas e período livre', async ({ page }) => {
  const lines = Array.from({ length: 60 }, (_, i) => `${day10(Y, M)};Compra ${i + 1};-1,00`)
  await importCsv(page, 'muitas.csv', ['Data;Descrição;Valor', ...lines, `${day10(Y - 1, 1)};Compra antiga;-7,00`].join('\n'), 61)

  await openPage(page, 'Transações')
  const items = page.getByRole('listitem').filter({ hasText: /Compra (\d+|antiga)/ })
  await expect(items).toHaveCount(50)
  await expect(page.getByText('Exibindo 50 de 60 (o CSV inclui todos)')).toBeVisible()
  await page.getByRole('button', { name: 'Mostrar mais 10' }).click()
  await expect(items).toHaveCount(60)
  await expect(page.getByRole('button', { name: /Mostrar mais/ })).toHaveCount(0)

  // período livre desde janeiro do ano passado: entra a compra antiga
  await page.getByRole('button', { name: 'Escolher período' }).click()
  await page.getByLabel('De', { exact: true }).fill(`${Y - 1}-01-01`)
  await expect(page.getByRole('heading', { name: new RegExp(`^Lançamentos de 01/01/${Y - 1} a `) })).toBeVisible()
  await expect(page.getByText('Exibindo 50 de 61 (o CSV inclui todos)')).toBeVisible()
  await expect(stat(page, 'Saldo do período')).toHaveText(/-R\$\s67,00/)
  await page.getByLabel('Buscar lançamentos').fill('antiga')
  await expect(items).toHaveCount(1)
  await expect(items.first()).toContainText(`10/01/${Y - 1}`)

  await page.getByLabel('Buscar lançamentos').fill('')
  await page.getByRole('button', { name: 'Ver por mês' }).click()
  await expect(stat(page, 'Saldo do mês')).toHaveText(/-R\$\s60,00/)
  await expect(page.getByRole('group', { name: 'Mês' })).toBeVisible()
})
