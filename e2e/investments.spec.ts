import { expect, test, type Page } from '@playwright/test'
import { addInvestment, card, json, mockExternalApis, openPage, signUp } from './helpers'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d) }
const money = (v: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)
const fromBr = (br: string) => br.split('/').reverse().join('-')
const toBr = (isoDate: string) => isoDate.split('-').reverse().join('/')

/**
 * Troca de aba e espera a nova ficar ativa: a troca é uma transição do React Router, e por alguns instantes a aba
 * anterior continua na tela (o "Ativo" da Carteira seria preenchido no lugar do de Proventos).
 */
async function openTab(page: Page, name: string) {
  const tab = page.getByRole('button', { name, exact: true })
  await tab.click()
  await expect(tab).toHaveAttribute('aria-pressed', 'true')
}

/** Séries do Banco Central por intervalo: CDI/Selic de 0,05% ao dia útil e IPCA de 0,5% ao mês. */
async function mockSgsHistory(page: Page) {
  await page.route(/api\.bcb\.gov\.br\/dados\/serie\/bcdata\.sgs\.(\d+)\/dados\?/, (r) => {
    const url = new URL(r.request().url())
    const series = /sgs\.(\d+)\//.exec(url.pathname)![1]
    const from = fromBr(url.searchParams.get('dataInicial')!)
    const to = fromBr(url.searchParams.get('dataFinal')!)
    const points: { data: string; valor: string }[] = []
    for (let d = new Date(`${from}T12:00:00`); iso(d) <= to; d.setDate(d.getDate() + 1)) {
      if (series === '433') { if (d.getDate() === 1) points.push({ data: toBr(iso(d)), valor: '0.5' }) }
      else if (d.getDay() !== 0 && d.getDay() !== 6) points.push({ data: toBr(iso(d)), valor: '0.05' })
    }
    return json(r, points)
  })
}

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  await mockSgsHistory(page)
  // cotação de PETR4 a R$ 30; o histórico do Ibovespa responde como o plano gratuito da brapi (fora do plano)
  await page.route('**/api/quote*', (r) => new URL(r.request().url()).searchParams.has('index')
    ? json(r, { error: 'plan_limit' }, 403)
    : json(r, { symbol: 'PETR4', name: 'Petrobras', price: 30, changePct: 0 }))
  await signUp(page)
  await openPage(page, 'Investimentos')
})

test('vendas com custo médio, venda maior que a posição, DARF, bens e direitos e proventos no IR', async ({ page }) => {
  await addInvestment(page, { ticker: 'PETR4', quantity: '100', price: '10', date: '2025-01-05' })
  await addInvestment(page, { ticker: 'PETR4', quantity: '100', price: '20', date: '2025-02-05' })
  await addInvestment(page, { kind: 'Venda', ticker: 'PETR4', quantity: '50', price: '25', fees: '5', date: '2025-03-10' })

  // custo médio R$ 15: a venda de 50 a R$ 25 com R$ 5 de taxa rende R$ 495
  const ops = card(page, 'Operações registradas')
  await expect(ops.getByRole('listitem')).toHaveCount(3)
  await expect(ops.getByRole('listitem').filter({ hasText: 'Venda' })).toContainText('Resultado da venda: R$ 495,00')
  const row = card(page, 'Posições').getByRole('row').filter({ hasText: 'PETR4' })
  await expect(row.getByRole('cell').nth(1)).toHaveText('150')
  await expect(row).toContainText('15,00')
  await expect(page.locator('p', { hasText: /^Resultado das vendas$/ }).locator('..')).toContainText('495,00')

  // vender mais do que havia na data é bloqueado no formulário, com a quantidade daquele dia
  await addInvestment(page, { kind: 'Venda', ticker: 'PETR4', quantity: '500', price: '30', date: '2025-03-11' })
  await expect(page.getByText('Em 11/03/2025 você tinha 150 de PETR4')).toBeVisible()
  await expect(ops.getByRole('listitem')).toHaveCount(3)

  // venda acima de R$ 20 mil no mês: tributável
  await addInvestment(page, { kind: 'Venda', ticker: 'PETR4', quantity: '100', price: '300', date: '2025-04-10' })
  await expect(ops.getByRole('listitem')).toHaveCount(4)
  await expect(row.getByRole('cell').nth(1)).toHaveText('50')

  await openTab(page, 'Proventos')
  for (const d of [{ kind: 'JCP', amount: '85', withheld: '15', date: '2025-05-10' }, { kind: 'Dividendo', amount: '100', date: '2025-06-10' }]) {
    await page.getByLabel('Ativo', { exact: true }).fill('petr4')
    await page.getByLabel('Tipo de provento').selectOption({ label: d.kind })
    await page.getByLabel('Valor recebido (R$)').fill(d.amount)
    if (d.withheld) await page.getByLabel(/^IR retido/).fill(d.withheld)
    await page.getByLabel('Data do pagamento').fill(d.date)
    await page.getByRole('button', { name: 'Adicionar provento' }).click()
    // regressão: o IR retido de um provento não passa para o seguinte
    await expect(page.getByLabel(/^IR retido/)).toHaveValue('')
  }
  const received = card(page, 'Proventos recebidos')
  await expect(received.getByRole('listitem')).toHaveCount(2)
  await expect(received).toContainText('IR retido R$ 15,00')

  await openTab(page, 'Imposto de renda')
  await expect(page.getByRole('note')).toContainText('confira a regra vigente')
  await page.getByLabel('Ano', { exact: true }).selectOption('2025')

  const monthly = card(page, 'Imposto mensal sobre vendas em 2025')
  const march = monthly.getByRole('row').filter({ hasText: 'março de 2025' })
  await expect(march).toContainText('Isento')
  await expect(march).toContainText('1.250,00')
  const april = monthly.getByRole('row').filter({ hasText: 'abril de 2025' })
  await expect(april).toContainText('Tributável')
  await expect(april).toContainText('28.500,00')
  await expect(april).toContainText('4.275,00') // 15% de R$ 28.500
  await expect(monthly.getByRole('listitem').filter({ hasText: 'Código 6015' })).toContainText('vence 30/05/2025')

  const assets = card(page, 'Bens e direitos em 31/12/2025')
  const petr = assets.getByRole('row').filter({ hasText: 'PETR4' })
  await expect(petr).toContainText('03 / 01')
  await expect(petr).toContainText('50 unidade(s) de PETR4 (ação), preço médio de R$ 15,00')
  await expect(petr.getByRole('cell').last()).toHaveText('R$ 750,00')

  const income = card(page, 'Rendimentos de 2025')
  await expect(income.getByRole('listitem').filter({ hasText: 'Dividendos' })).toContainText('100,00')
  await expect(income.getByRole('listitem').filter({ hasText: 'Lucro com ações' })).toContainText('495,00')
  await expect(income.getByRole('listitem').filter({ hasText: 'JCP' })).toContainText('IR retido na fonte: R$ 15,00')

  // ganho total = valor atual (50 × R$ 30) + retiradas (vendas e proventos) − aportes
  await openTab(page, 'Evolução')
  await expect(page.locator('p', { hasText: /^Ganho total$/ }).locator('..')).toContainText('29.930,00')

  await openTab(page, 'Proventos')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Excluir provento de PETR4 de 10/06/2025' }).click()
  await expect(received.getByRole('listitem')).toHaveCount(1)
})

test('renda fixa estimada pelo indexador, exterior com preço informado e comparação com os indicadores', async ({ page }) => {
  // prefixado de 10% ao ano aplicado há exatamente 365 dias: R$ 1.100 bruto, IR de 17,5% sobre o ganho
  await page.getByLabel('Classe').selectOption({ label: 'Renda fixa' })
  await page.getByLabel('Ativo', { exact: true }).fill('CDB Pre 10')
  await page.getByLabel('Quantidade').fill('1')
  await page.getByLabel('Preço (R$)').fill('1000')
  await page.getByLabel('Data', { exact: true }).fill(daysAgo(365))
  await page.getByLabel('Indexador').selectOption({ label: 'Prefixado' })
  await page.getByLabel('Taxa (% ao ano)').fill('10')
  await page.getByRole('button', { name: 'Adicionar' }).click()

  const positions = card(page, 'Posições')
  const pre = positions.getByRole('row').filter({ hasText: 'CDB PRE 10' })
  await expect(pre).toContainText('10% ao ano')
  await expect(pre).toContainText('estimado')
  await expect(pre).toContainText('1.100,00')
  await expect(pre).toContainText('líquido ≈ R$ 1.082,50')
  await expect(pre).toContainText('10,00%')

  // 100% do CDI há 10 dias: cada dia útil rende 0,05% (série simulada do Banco Central)
  const cdiDate = daysAgo(10)
  await page.getByLabel('Classe').selectOption({ label: 'Renda fixa' })
  await page.getByLabel('Ativo', { exact: true }).fill('CDB DI')
  await page.getByLabel('Quantidade').fill('1')
  await page.getByLabel('Preço (R$)').fill('1000')
  await page.getByLabel('Data', { exact: true }).fill(cdiDate)
  await page.getByLabel('Indexador').selectOption({ label: '% do CDI' })
  await page.getByLabel('Taxa (% do CDI)').fill('100')
  await page.getByRole('button', { name: 'Adicionar' }).click()
  let businessDays = 0
  for (let d = new Date(`${cdiDate}T12:00:00`); iso(d) < iso(new Date()); d.setDate(d.getDate() + 1)) if (d.getDay() !== 0 && d.getDay() !== 6) businessDays++
  const di = positions.getByRole('row').filter({ hasText: 'CDB DI' })
  await expect(di).toContainText('100% do CDI')
  await expect(di).toContainText(money(Math.round(1000 * 1.0005 ** businessDays * 100) / 100))

  // editar recarrega as condições da renda fixa; cancelar volta ao formulário limpo
  await page.getByRole('button', { name: 'Editar compra de CDB DI' }).click()
  await expect(page.getByLabel('Indexador')).toHaveValue('cdi')
  await expect(page.getByLabel('Taxa (% do CDI)')).toHaveValue('100')
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByLabel('Ativo', { exact: true })).toHaveValue('')

  // exterior: custo em reais pelo dólar da compra; sem preço informado, vale o custo
  await page.getByLabel('Classe').selectOption({ label: 'Exterior (US$)' })
  await page.getByLabel('Ativo', { exact: true }).fill('voo')
  await page.getByLabel('Quantidade').fill('2')
  await page.getByLabel('Preço (US$)').fill('500')
  await page.getByLabel('Dólar na data (R$)').fill('5')
  await page.getByRole('button', { name: 'Adicionar' }).click()
  const voo = positions.getByRole('row').filter({ hasText: 'VOO' })
  await expect(voo).toContainText('US$ 500,00')
  await expect(voo).toContainText('5.000,00')

  await voo.getByRole('button', { name: 'Informar preço de VOO' }).click()
  await page.getByLabel('Preço por unidade (US$)').fill('550')
  await page.getByRole('button', { name: 'Salvar preço' }).click()
  // 2 × US$ 550 × R$ 5,50 (dólar de hoje) = R$ 6.050
  await expect(voo).toContainText('6.050,00')
  await expect(voo).toContainText('informado em')
  await expect(voo).toContainText('1.050,00')

  await openTab(page, 'Evolução')
  const compare = card(page, 'Comparação com indicadores')
  await expect(compare.getByRole('row').filter({ hasText: 'CDI' })).toContainText(/R\$\s[\d.]+,\d{2}\s(acima|abaixo)/)
  await expect(compare.getByRole('row').filter({ hasText: 'IPCA' })).toContainText(/R\$\s[\d.]+,\d{2}\s(acima|abaixo)/)
  const ibov = compare.getByRole('row').filter({ hasText: 'Ibovespa' })
  await expect(ibov).toContainText('indisponível')
  await expect(ibov).toContainText('não cobre esse período')

  // o mês atual entra na evolução com o valor ao vivo; a fotografia do mês é gravada e sobrevive ao recarregar
  await page.reload()
  await page.getByText('Ver dados em tabela').click()
  const now = new Date()
  const thisMonth = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(now)
  await expect(card(page, 'Evolução da carteira').getByRole('row').filter({ hasText: thisMonth })).toContainText(/R\$\s[\d.]+,\d{2}.*R\$\s[\d.]+,\d{2}/)
})
