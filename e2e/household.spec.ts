import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { addTransaction, card, mockExternalApis, openPage, signUp, uniqueEmail } from './helpers'

// Firestore do emulador: "Bearer owner" ignora as regras (só para conferir o que ficou gravado).
const FIRESTORE = 'http://127.0.0.1:8080/v1/projects/demo-e2e/databases/(default)/documents'

async function listDocs(request: APIRequestContext, path: string): Promise<string[]> {
  const res = await request.get(`${FIRESTORE}/${path}`, { headers: { Authorization: 'Bearer owner' } })
  const body = (await res.json()) as { documents?: { name: string }[] }
  return (body.documents ?? []).map((d) => d.name.split('/').pop()!)
}

const houseCard = (page: Page, name: string) => card(page, `Casa “${name}”`)
const transactionsList = (page: Page) => page.getByRole('main')

async function createHouse(page: Page, name: string) {
  await openPage(page, 'Configurações')
  await page.getByLabel('Nome da nova casa').fill(name)
  await page.getByRole('button', { name: 'Criar casa' }).click()
  await expect(page.getByText(`Casa compartilhada: ${name}.`)).toBeVisible()
  await expect(houseCard(page, name)).toBeVisible()
}

async function createInviteLink(page: Page, house: string) {
  await houseCard(page, house).getByRole('button', { name: 'Gerar link de convite' }).click()
  const link = page.getByLabel(/^Link do convite válido até/)
  await expect(link).toHaveCount(1)
  return new URL(await link.inputValue())
}

/** Outra pessoa, em outro navegador: abre o link do convite, cria a conta e cai de volta no convite. */
async function guestFromInvite(browser: Browser, invite: URL, name: string) {
  const context = await browser.newContext({ locale: 'pt-BR' })
  const page = await context.newPage()
  await mockExternalApis(page)
  await page.goto(`${invite.pathname}${invite.search}`)
  await expect(page).toHaveURL(/\/login/)
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await page.getByLabel('Nome').fill(name)
  await page.getByLabel('E-mail').fill(uniqueEmail())
  await page.getByLabel('Senha', { exact: true }).fill('Senha1234')
  await page.getByLabel(/^Li e aceito/).check()
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Convite para casa compartilhada' })).toBeVisible()
  return { context, page }
}

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
})

test('casa compartilhada: convite, dados em comum, investimentos pessoais e remoção de membro', async ({ page, browser, request }) => {
  test.setTimeout(150_000)
  const HOUSE = 'Casa Teste'
  await signUp(page, undefined, undefined, 'Ana Dona')

  // um gasto pessoal antes da casa: não pode aparecer para a casa
  await openPage(page, 'Transações')
  await addTransaction(page, { type: 'Despesa', description: 'Gasto pessoal da Ana', amount: '30' })

  await createHouse(page, HOUSE)
  await expect(houseCard(page, HOUSE).getByRole('list', { name: 'Membros da casa' })).toContainText('Ana Dona (você)')
  const invite = await createInviteLink(page, HOUSE)
  const hid = invite.searchParams.get('casa')!
  expect(invite.pathname).toBe('/convite')

  await openPage(page, 'Transações')
  await expect(transactionsList(page).getByText('Gasto pessoal da Ana')).toHaveCount(0)
  await addTransaction(page, { type: 'Despesa', description: 'Mercado da casa', amount: '200' })

  // o convidado entra pelo link (criando a conta no caminho)
  const beto = await guestFromInvite(browser, invite, 'Beto Membro')
  await expect(beto.page.getByText(`Você foi convidado(a) para a casa “${HOUSE}”.`)).toBeVisible()
  await expect(beto.page.getByText('Os outros membros veem o seu nome (Beto Membro), mas não o seu e-mail.')).toBeVisible()
  await beto.page.getByRole('button', { name: 'Entrar na casa' }).click()
  await expect(beto.page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible()
  await expect(beto.page.getByText(`Casa compartilhada: ${HOUSE}.`)).toBeVisible()
  await openPage(beto.page, 'Transações')
  await expect(beto.page.getByRole('listitem').getByText('Mercado da casa', { exact: true })).toBeVisible()
  await expect(transactionsList(beto.page).getByText('Gasto pessoal da Ana')).toHaveCount(0)
  await addTransaction(beto.page, { type: 'Despesa', description: 'Feira do Beto', amount: '80' })

  // em tempo real para a dona
  await expect(page.getByRole('listitem').getByText('Feira do Beto', { exact: true })).toBeVisible()

  // investimentos continuam pessoais mesmo com a casa aberta
  await openPage(beto.page, 'Investimentos')
  await expect(beto.page.getByText(`Casa compartilhada: ${HOUSE}.`)).toBeVisible()

  // a área pessoal da dona continua lá, pelo seletor
  await page.getByRole('combobox', { name: 'Área' }).selectOption({ label: 'Pessoal' })
  await expect(page.getByText(`Casa compartilhada: ${HOUSE}.`)).toHaveCount(0)
  await expect(page.getByRole('listitem').getByText('Gasto pessoal da Ana', { exact: true })).toBeVisible()
  await expect(transactionsList(page).getByText('Feira do Beto')).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Área' }).selectOption({ label: `Casa: ${HOUSE}` })
  await expect(page.getByRole('listitem').getByText('Feira do Beto', { exact: true })).toBeVisible()

  // o convite foi consumido: não serve para uma terceira pessoa
  expect(await listDocs(request, `households/${hid}/invites`)).toEqual([])
  const carla = await guestFromInvite(browser, invite, 'Carla Fora')
  await expect(carla.page.getByText('Este convite não vale mais')).toBeVisible()
  await expect(carla.page.getByRole('combobox', { name: 'Área' })).toHaveCount(0)
  await carla.context.close()

  // a dona vê o membro e o remove; o Beto volta para a área pessoal com um aviso
  await openPage(page, 'Configurações')
  const members = houseCard(page, HOUSE).getByRole('list', { name: 'Membros da casa' })
  await expect(members).toContainText('Beto Membro')
  await page.getByRole('button', { name: 'Remover Beto Membro' }).click()
  await page.getByRole('button', { name: 'Confirmar remoção' }).click()
  await expect(members).not.toContainText('Beto Membro')

  await expect(beto.page.getByText(`Você não faz mais parte da casa “${HOUSE}”.`)).toBeVisible()
  await expect(beto.page.getByRole('combobox', { name: 'Área' })).toHaveCount(0)
  await openPage(beto.page, 'Transações')
  await expect(transactionsList(beto.page).getByText('Mercado da casa')).toHaveCount(0)
  await beto.context.close()
})

test('membro sai da casa; a dona exclui a casa e os dados dela', async ({ page, browser, request }) => {
  test.setTimeout(120_000)
  const HOUSE = 'Apê'
  await signUp(page, undefined, undefined, 'Dora Dona')
  await createHouse(page, HOUSE)
  const invite = await createInviteLink(page, HOUSE)
  const hid = invite.searchParams.get('casa')!
  await openPage(page, 'Transações')
  await addTransaction(page, { type: 'Receita', description: 'Aluguel recebido', amount: '900' })

  const eva = await guestFromInvite(browser, invite, 'Eva Membro')
  await eva.page.getByRole('button', { name: 'Entrar na casa' }).click()
  await expect(eva.page.getByText(`Casa compartilhada: ${HOUSE}.`)).toBeVisible()
  // abrir o mesmo link de novo só leva à casa
  await eva.page.goto(`${invite.pathname}${invite.search}`)
  await expect(eva.page.getByText(`Você já faz parte da casa “${HOUSE}”.`)).toBeVisible()

  await openPage(eva.page, 'Configurações')
  await expect(houseCard(eva.page, HOUSE).getByRole('button', { name: 'Gerar link de convite' })).toHaveCount(0)
  await eva.page.getByRole('button', { name: 'Sair da casa' }).click()
  // escopo do cartão: o menu também tem um "Sair" (da conta)
  await houseCard(eva.page, HOUSE).getByRole('button', { name: 'Sair', exact: true }).click()
  await expect(eva.page.getByText(`Casa compartilhada: ${HOUSE}.`)).toHaveCount(0)
  await expect(card(eva.page, 'Casa compartilhada')).toBeVisible()
  await eva.context.close()

  await openPage(page, 'Configurações')
  await expect(houseCard(page, HOUSE).getByRole('list', { name: 'Membros da casa' })).not.toContainText('Eva Membro')
  await page.getByRole('button', { name: 'Excluir casa' }).click()
  const dialog = page.getByRole('dialog', { name: 'Excluir a casa' })
  const confirm = dialog.getByRole('button', { name: 'Excluir casa definitivamente' })
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel('Digite o nome da casa para confirmar').fill(HOUSE)
  await confirm.click()
  await expect(card(page, 'Casa compartilhada')).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Área' })).toHaveCount(0)

  expect(await listDocs(request, `households/${hid}/transactions`)).toEqual([])
  expect(await listDocs(request, `households/${hid}/members`)).toEqual([])
  const house = await request.get(`${FIRESTORE}/households/${hid}`, { headers: { Authorization: 'Bearer owner' } })
  expect(house.status()).toBe(404)
})
