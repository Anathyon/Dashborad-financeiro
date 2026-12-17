import { expect, test, type Page } from '@playwright/test'
import { addAccount, mockExternalApis, openPage, signUp } from './helpers'

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  page.on('dialog', (d) => d.accept())
  await signUp(page)
})

// lançamentos de hoje: aparecem no mês aberto por padrão em Transações
const now = new Date()
const pad = (n: number) => String(n).padStart(2, '0')
const ymd = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
const iso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
const br = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`

/** OFX 1.x como os bancos exportam: SGML, Windows-1252 (os acentos só saem certos se a leitura cair para 1252). */
const ofx = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL
<BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${ymd}120000[-3:BRT]<TRNAMT>-23.90<FITID>A1<MEMO>PADARIA SÃO JOSÉ</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${ymd}<TRNAMT>-31.50<FITID>A2<MEMO>UBER *TRIP</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>${ymd}<TRNAMT>5000.00<FITID>A3<MEMO>SALARIO EMPRESA XYZ</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${ymd}<TRNAMT>-150.00<FITID>A4<MEMO>CONTA DE LUZ ENEL</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${ymd}<TRNAMT>-800.00<FITID>A5<MEMO>PAGTO FATURA CARTAO</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>
`

const fileInput = (page: Page) => page.getByLabel('Arquivo (OFX ou CSV)')
const pick = (page: Page, name: string, content: string, encoding: BufferEncoding = 'utf8') =>
  fileInput(page).setInputFiles({ name, mimeType: name.endsWith('.ofx') ? 'application/x-ofx' : 'text/csv', buffer: Buffer.from(content, encoding) })
const item = (page: Page, text: string) => page.getByRole('list', { name: 'Lançamentos do extrato' }).getByRole('listitem').filter({ hasText: text })
const importButton = (page: Page) => page.getByRole('button', { name: /^Importar \d+ lançamentos?$/ })

test('OFX: regra, sugestão, possível duplicado, fatura, reimportação sem duplicar e categoria aprendida', async ({ page }) => {
  // regra do usuário: vale antes do dicionário (que diria Transporte para "uber")
  await openPage(page, 'Configurações')
  await page.getByLabel('Quando a descrição contiver').fill('uber')
  await page.getByLabel('Usar a categoria').selectOption('Lazer')
  await page.getByRole('button', { name: 'Adicionar regra' }).click()
  await expect(page.getByRole('list', { name: 'Suas regras de categorização' })).toContainText('“uber” → Lazer')
  // trecho repetido no mesmo tipo é recusado
  await page.getByLabel('Quando a descrição contiver').fill('UBER')
  await page.getByRole('button', { name: 'Adicionar regra' }).click()
  await expect(page.getByText('Você já tem uma regra para esse trecho')).toBeVisible()
  await page.getByLabel('Quando a descrição contiver').fill('')

  await openPage(page, 'Contas')
  await addAccount(page, { name: 'Itaú', kind: 'Conta corrente', initialBalance: '1000' })

  // lançado à mão antes de importar: a linha igual do extrato vira "possível duplicado"
  await openPage(page, 'Transações')
  await page.getByLabel('Descrição').fill('Conta de luz')
  await page.getByLabel('Valor (R$)').fill('150')
  await page.getByLabel('Conta', { exact: true }).selectOption({ label: 'Itaú' })
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByRole('listitem').getByText('Conta de luz', { exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Importar extrato' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Importar extrato' })).toBeVisible()
  await expect(page.getByLabel('Conta do extrato').locator('option:checked')).toHaveText('Itaú')

  await pick(page, 'extrato.ofx', ofx, 'latin1')
  await expect(page.getByText('5 lançamentos em extrato.ofx')).toBeVisible()
  // sem os campos de sinal no OFX, a opção de inverter existe, mas fica desmarcada (no OFX a compra já é negativa)
  await expect(page.getByLabel(/Os gastos aparecem como valores positivos/)).not.toBeChecked()

  await expect(page.getByLabel(`Importar PADARIA SÃO JOSÉ de ${br}`)).toBeChecked()
  await expect(page.getByLabel(`Categoria de PADARIA SÃO JOSÉ de ${br}`)).toHaveValue('Alimentação')
  await expect(item(page, 'PADARIA SÃO JOSÉ')).toContainText('sugestão automática')
  await expect(page.getByLabel(`Categoria de UBER *TRIP de ${br}`)).toHaveValue('Lazer')
  await expect(item(page, 'UBER *TRIP')).toContainText('pela sua regra')
  await expect(page.getByLabel(`Categoria de SALARIO EMPRESA XYZ de ${br}`)).toHaveValue('Salário')
  await expect(item(page, 'SALARIO EMPRESA XYZ')).toContainText(/\+\sR\$\s5\.000,00/)
  await expect(page.getByLabel(`Importar CONTA DE LUZ ENEL de ${br}`)).not.toBeChecked()
  await expect(item(page, 'CONTA DE LUZ ENEL')).toContainText(`parece já lançado: “Conta de luz” em ${br}`)
  await expect(page.getByLabel(`Importar PAGTO FATURA CARTAO de ${br}`)).not.toBeChecked()
  await expect(item(page, 'PAGTO FATURA CARTAO')).toContainText('parece pagamento de fatura')
  await expect(page.getByText('3 marcados')).toBeVisible()
  await expect(page.getByText('1 possível duplicado · 1 pagamento de fatura')).toBeVisible()

  // a categoria trocada aqui é lembrada na próxima importação
  await page.getByLabel(`Categoria de PADARIA SÃO JOSÉ de ${br}`).selectOption('Compras')
  await importButton(page).click()
  await expect(page.getByText('3 lançamentos importados.')).toBeVisible()
  await expect(page.getByLabel(`Importar PADARIA SÃO JOSÉ de ${br}`)).toBeDisabled()
  await expect(importButton(page)).toHaveText('Importar 0 lançamentos')
  await expect(importButton(page)).toBeDisabled()

  // o mesmo arquivo de novo: nada é duplicado
  await pick(page, 'extrato.ofx', ofx, 'latin1')
  await expect(page.getByText('3 já importados · 1 possível duplicado · 1 pagamento de fatura')).toBeVisible()
  await expect(importButton(page)).toBeDisabled()

  // outro arquivo (CSV) com o mesmo estabelecimento escrito de outro jeito
  await pick(page, 'extrato.csv', `Data;Descrição;Valor\n${br};Padaria Sao Jose 0412;-10,00\n${br};Mercado Bom Preço;-80,00\n`)
  await expect(page.getByLabel(`Categoria de Padaria Sao Jose 0412 de ${br}`)).toHaveValue('Compras')
  await expect(item(page, 'Padaria Sao Jose 0412')).toContainText('como da última vez')
  await expect(page.getByLabel(`Categoria de Mercado Bom Preço de ${br}`)).toHaveValue('Alimentação')
  await importButton(page).click()
  await expect(page.getByText('2 lançamentos importados.')).toBeVisible()

  await page.getByRole('link', { name: 'Ver em Transações' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Transações' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'PADARIA SÃO JOSÉ' })).toContainText(`Compras · ${br} · Itaú`)
  await expect(page.getByRole('listitem').filter({ hasText: 'UBER *TRIP' })).toContainText('Lazer')
  await expect(page.getByRole('listitem').filter({ hasText: 'CONTA DE LUZ ENEL' })).toHaveCount(0)
  await expect(page.getByRole('listitem').filter({ hasText: 'PAGTO FATURA' })).toHaveCount(0)

  // 1000 − 150 (à mão) − 23,90 − 31,50 + 5000 − 10 − 80
  await openPage(page, 'Contas')
  await expect(page.getByLabel('Saldo de Itaú')).toHaveText('R$ 5.704,60')

  await openPage(page, 'Configurações')
  await page.getByRole('button', { name: 'Excluir regra uber (despesa)' }).click()
  await expect(page.getByText('Nenhuma regra ainda.')).toBeVisible()
})

test('CSV de cartão: compras positivas, atalho da conta e arquivos que não servem', async ({ page }) => {
  await openPage(page, 'Contas')
  await addAccount(page, { name: 'Itaú', kind: 'Conta corrente', initialBalance: '0' })
  await addAccount(page, { name: 'Nubank', kind: 'Cartão de crédito', initialBalance: '0', closingDay: '10', dueDay: '17' })
  await page.getByRole('link', { name: 'Importar extrato da conta Nubank' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Importar extrato' })).toBeVisible()
  await expect(page.getByLabel('Conta do extrato').locator('option:checked')).toHaveText('Nubank')

  await pick(page, 'fatura.pdf', '%PDF-1.7\n%âãÏÓ\n')
  await expect(page.getByText('Este arquivo é um PDF. Exporte o extrato do banco em OFX ou CSV.')).toBeVisible()
  await pick(page, 'planilha.csv', 'Nome;Telefone\nMaria;1234\n')
  await expect(page.getByText(/Não encontramos as colunas de data, descrição e valor/)).toBeVisible()

  await pick(page, 'fatura.csv', `date,title,amount\n${iso},Netflix.com,55.90\n${iso},Ifood *Restaurante,42.50\n${iso},Pagamento recebido,-500.00\n${iso},Estorno Loja X,-30.00\n`)
  // fatura de cartão em CSV: compra vem positiva, então a inversão já vem marcada
  const invert = page.getByLabel(/Os gastos aparecem como valores positivos/)
  await expect(invert).toBeChecked()
  await expect(item(page, 'Netflix.com')).toContainText(/−\sR\$\s55,90/)
  await expect(page.getByLabel(`Categoria de Netflix.com de ${br}`)).toHaveValue('Assinaturas')
  await expect(page.getByLabel(`Categoria de Ifood *Restaurante de ${br}`)).toHaveValue('Alimentação')
  await expect(item(page, 'Estorno Loja X')).toContainText(/\+\sR\$\s30,00/)
  await expect(page.getByLabel(`Importar Pagamento recebido de ${br}`)).not.toBeChecked()

  await invert.uncheck()
  await expect(item(page, 'Netflix.com')).toContainText(/\+\sR\$\s55,90/)
  await invert.check()
  await expect(item(page, 'Netflix.com')).toContainText(/−\sR\$\s55,90/)

  await importButton(page).click()
  await expect(page.getByText('3 lançamentos importados.')).toBeVisible()

  // −55,90 − 42,50 + 30 (estorno); o pagamento da fatura ficou de fora
  await openPage(page, 'Contas')
  await expect(page.getByLabel('Saldo de Nubank')).toHaveText('-R$ 68,40')
  await expect(page.getByLabel('Saldo de Itaú')).toHaveText('R$ 0,00')
})

test('extrato longo: prévia em páginas e importação de tudo de uma vez', async ({ page }) => {
  await page.goto('/importar')
  await expect(page.getByRole('heading', { level: 1, name: 'Importar extrato' })).toBeVisible()
  await expect(page.getByLabel('Conta do extrato').locator('option:checked')).toHaveText('Sem conta')

  const lines = Array.from({ length: 130 }, (_, i) => `${br};Compra ${i + 1};-1,00`)
  await pick(page, 'longo.csv', ['Data;Descrição;Valor', ...lines].join('\n'))
  await expect(page.getByText('130 lançamentos em longo.csv')).toBeVisible()
  const rows = page.getByRole('list', { name: 'Lançamentos do extrato' }).getByRole('listitem')
  await expect(rows).toHaveCount(100)
  await expect(page.getByText('Página 1 de 2')).toBeVisible()
  await page.getByRole('button', { name: 'Próximos' }).click()
  await expect(page.getByText('Página 2 de 2')).toBeVisible()
  await expect(rows).toHaveCount(30)

  await page.getByRole('button', { name: 'Desmarcar todos', exact: true }).click()
  await expect(importButton(page)).toBeDisabled()
  await page.getByRole('button', { name: 'Marcar todos', exact: true }).click()
  await expect(importButton(page)).toHaveText('Importar 130 lançamentos')
  await importButton(page).click()
  await expect(page.getByText('130 lançamentos importados.')).toBeVisible()
  await expect(page.getByText('130 já importados')).toBeVisible()
})
