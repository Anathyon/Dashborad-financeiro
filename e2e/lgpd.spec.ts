import { readFile } from 'node:fs/promises'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { LEGAL_VERSION } from '../src/features/legal/legalVersion'
import { addTransaction, mockExternalApis, openPage, signUp, uniqueEmail } from './helpers'

// Emuladores (ver playwright.config.ts): REST do Auth e do Firestore. "Bearer owner" ignora as regras (só no emulador).
const PROJECT = 'demo-e2e'
const AUTH = `http://127.0.0.1:9099`
const FIRESTORE = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`
const OWNER = { Authorization: 'Bearer owner' }

async function uidOf(request: APIRequestContext, email: string, password: string): Promise<string> {
  const res = await request.post(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-key`, { data: { email, password, returnSecureToken: true } })
  return ((await res.json()) as { localId: string }).localId
}

async function listDocs(request: APIRequestContext, path: string): Promise<string[]> {
  const res = await request.get(`${FIRESTORE}/${path}`, { headers: OWNER })
  const body = (await res.json()) as { documents?: { name: string }[] }
  return (body.documents ?? []).map((d) => d.name.split('/').pop()!)
}

/** Login sem esperar a Visão geral: com o pedido de aceite aberto, o resto da página fica inerte. */
async function enter(page: Page, email: string, password: string) {
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

const settingsCard = (page: Page, title: string) => page.getByRole('heading', { name: title, level: 2, exact: true }).locator('xpath=ancestor::section[1]')

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
})

test('termos e privacidade são públicos e o cadastro exige o aceite', async ({ page }) => {
  await page.goto('/termos')
  await expect(page.getByRole('heading', { level: 1, name: 'Termos de uso' })).toBeVisible()
  await expect(page).toHaveTitle('Termos de uso · FinDash')
  await page.getByRole('navigation', { name: 'Documentos' }).getByRole('link', { name: 'Privacidade' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Política de privacidade' })).toBeVisible()
  await expect(page.getByText('art. 18 da LGPD')).toBeVisible()

  await page.goto('/login')
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await page.getByLabel('E-mail').fill(uniqueEmail())
  await page.getByLabel('Senha', { exact: true }).fill('Senha1234')
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await expect(page.getByText('Para criar a conta, aceite os Termos de uso e a Política de privacidade')).toBeVisible()
  await expect(page.getByLabel(/^Li e aceito/)).toHaveAttribute('aria-invalid', 'true')
  // o Google também passa pelo aceite no cadastro
  await page.getByRole('button', { name: 'Continuar com Google' }).click()
  await expect(page.getByText('Para criar a conta, aceite os Termos de uso e a Política de privacidade')).toBeVisible()
  await expect(page).toHaveURL(/\/login/)
})

test('quem ainda não aceitou a versão vigente vê o pedido de aceite ao entrar', async ({ page, request }) => {
  // conta "antiga", de antes dos termos: criada direto no emulador, sem o registro de aceite
  const email = uniqueEmail()
  const password = 'Senha1234'
  await request.post(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key`, { data: { email, password, returnSecureToken: true } })
  const uid = await uidOf(request, email, password)
  await page.goto('/login')
  await enter(page, email, password)

  const dialog = page.getByRole('dialog', { name: 'Termos de uso e privacidade' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape') // não fecha sem aceitar
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Aceitar e continuar' })).toBeDisabled()
  await dialog.getByLabel('Li e aceito os Termos de uso e a Política de privacidade').check()
  await dialog.getByRole('button', { name: 'Aceitar e continuar' }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(() => listDocs(request, `users/${uid}/consents`)).toEqual([LEGAL_VERSION])
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible()
  await expect(dialog).toBeHidden()
})

test('recarregar logo após o cadastro não pede o aceite de novo, e o aceite chega ao servidor', async ({ page, request }) => {
  const { email, password } = await signUp(page)
  // recarrega na hora: a gravação do aceite feita no cadastro pode ainda não ter saído do navegador
  await page.goto('/importar')
  await expect(page.getByRole('heading', { level: 1, name: 'Importar extrato' })).toBeVisible()
  const uid = await uidOf(request, email, password)
  await expect.poll(() => listDocs(request, `users/${uid}/consents`)).toEqual([LEGAL_VERSION])
  await expect(page.getByRole('dialog', { name: 'Termos de uso e privacidade' })).toHaveCount(0)
})

test('"Sair" no pedido de aceite volta para o login', async ({ page, request }) => {
  const email = uniqueEmail()
  await request.post(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key`, { data: { email, password: 'Senha1234', returnSecureToken: true } })
  await page.goto('/login')
  await enter(page, email, 'Senha1234')
  await page.getByRole('dialog', { name: 'Termos de uso e privacidade' }).getByRole('button', { name: 'Sair' }).click()
  await expect(page).toHaveURL(/\/login/)
})

test('confirmação de e-mail: aviso após o cadastro, reenvio e "Já confirmei"', async ({ page, request }) => {
  const { email } = await signUp(page)
  const banner = page.getByText('Confirme seu e-mail').locator('xpath=../..')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText(email)

  await banner.getByRole('button', { name: 'Já confirmei' }).click()
  await expect(banner.getByRole('status')).toHaveText('Ainda não consta a confirmação. Abra o link do e-mail e tente de novo.')
  await banner.getByRole('button', { name: 'Reenviar e-mail' }).click()
  await expect(banner.getByRole('status')).toHaveText('E-mail reenviado. Confira também a caixa de spam.')
  await expect(banner.getByRole('button', { name: /^Reenviar e-mail \(\d+ s\)$/ })).toBeDisabled()

  // abre o link de confirmação que o emulador "enviou"
  const codes = (await (await request.get(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json()) as { oobCodes: { email: string; requestType: string; oobLink: string }[] }
  const link = codes.oobCodes.find((c) => c.email === email && c.requestType === 'VERIFY_EMAIL')!.oobLink
  await request.get(link)
  await banner.getByRole('button', { name: 'Já confirmei' }).click()
  await expect(page.getByText('Confirme seu e-mail')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible()
  await expect(page.getByText('Confirme seu e-mail')).toHaveCount(0)
})

test('"Agora não" esconde o aviso de confirmação até fechar a aba', async ({ page }) => {
  await signUp(page)
  await page.getByRole('button', { name: 'Agora não' }).click()
  await expect(page.getByText('Confirme seu e-mail')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible()
  await expect(page.getByText('Confirme seu e-mail')).toHaveCount(0)
})

test('baixar meus dados e excluir a conta apagam tudo de verdade', async ({ page, request }) => {
  const { email, password } = await signUp(page)
  const uid = await uidOf(request, email, password)
  await openPage(page, 'Transações')
  await addTransaction(page, { type: 'Despesa', description: 'Mercado do mês', amount: '250' })
  await expect.poll(() => listDocs(request, `users/${uid}/transactions`)).toHaveLength(1)

  await openPage(page, 'Configurações')
  const data = settingsCard(page, 'Seus dados')
  const downloading = page.waitForEvent('download')
  await data.getByRole('button', { name: 'Baixar meus dados' }).click()
  const file = await downloading
  expect(file.suggestedFilename()).toMatch(/^findash-dados-\d{4}-\d{2}-\d{2}\.json$/)
  const exported = JSON.parse(await readFile((await file.path())!, 'utf8')) as { formato: string; conta: { email: string }; colecoes: Record<string, { description?: string; createdAt?: string }[]> }
  expect(exported.formato).toBe('findash-dados')
  expect(exported.conta.email).toBe(email)
  expect(exported.colecoes.transactions).toHaveLength(1)
  expect(exported.colecoes.transactions![0]).toMatchObject({ description: 'Mercado do mês', createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) })
  expect(exported.colecoes.consents).toHaveLength(1)
  await expect(data.getByRole('status')).toHaveText(/^Arquivo gerado com \d+ registro\(s\)\.$/)

  await data.getByRole('button', { name: 'Excluir minha conta' }).click()
  const dialog = page.getByRole('dialog', { name: 'Excluir conta' })
  const confirm = dialog.getByRole('button', { name: 'Excluir conta definitivamente' })
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel('Digite EXCLUIR para confirmar').fill('excluir')
  await dialog.getByLabel('Sua senha').fill('SenhaErrada1')
  await confirm.click()
  await expect(dialog.getByRole('alert')).toHaveText('Senha incorreta.')
  await expect.poll(() => listDocs(request, `users/${uid}/transactions`)).toHaveLength(1) // nada foi apagado

  await dialog.getByLabel('Sua senha').fill(password)
  await confirm.click()
  await expect(page).toHaveURL(/\/login\?conta=excluida$/)
  await expect(page.getByRole('status')).toHaveText('Sua conta e todos os seus dados foram excluídos.')
  for (const coll of ['transactions', 'consents']) expect(await listDocs(request, `users/${uid}/${coll}`)).toEqual([])

  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.') // a conta não existe mais
})
