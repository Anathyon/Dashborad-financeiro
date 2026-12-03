// @vitest-environment node
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, addDoc, getDocs } from 'firebase/firestore'
import { readFileSync } from 'node:fs'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  })
})
afterAll(() => env.cleanup())
beforeEach(() => env.clearFirestore())

const alice = () => env.authenticatedContext('alice').firestore() as never
const bob = () => env.authenticatedContext('bob').firestore() as never
const anon = () => env.unauthenticatedContext().firestore() as never

const tx = (over: Record<string, unknown> = {}) => ({ type: 'expense', description: 'Mercado', amount: 150.5, category: 'Alimentação', date: '2026-12-03', ...over })
const inv = (over: Record<string, unknown> = {}) => ({ ticker: 'PETR4', assetClass: 'stock', quantity: 10, averagePrice: 38.2, purchaseDate: '2026-12-01', ...over })

describe('isolamento entre usuários', () => {
  it('anônimo não lê nem escreve', async () => {
    await assertFails(getDoc(doc(anon(), 'users/alice/transactions/t1')))
    await assertFails(setDoc(doc(anon(), 'users/alice/transactions/t1'), tx()))
  })
  it('usuário acessa os próprios dados', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/transactions/t1'), tx()))
    await assertSucceeds(getDoc(doc(alice(), 'users/alice/transactions/t1')))
    await assertSucceeds(getDocs(collection(alice(), 'users/alice/transactions')))
  })
  it('usuário NÃO acessa dados de outro usuário', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'users/alice/transactions/t1'), tx()) })
    await assertFails(getDoc(doc(bob(), 'users/alice/transactions/t1')))
    await assertFails(getDocs(collection(bob(), 'users/alice/transactions')))
    await assertFails(setDoc(doc(bob(), 'users/alice/transactions/t2'), tx()))
    await assertFails(updateDoc(doc(bob(), 'users/alice/transactions/t1'), { amount: 1 }))
    await assertFails(deleteDoc(doc(bob(), 'users/alice/transactions/t1')))
  })
  it('nega coleções fora do escopo do usuário', async () => {
    await assertFails(setDoc(doc(alice(), 'users/alice/segredos/x'), { a: 1 }))
    await assertFails(setDoc(doc(alice(), 'users/alice'), { admin: true }))
    await assertFails(setDoc(doc(alice(), 'admins/alice'), { a: 1 }))
    await assertFails(getDoc(doc(alice(), 'config/app')))
  })
})

describe('validação de transações', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/transactions'), data as never)

  it('aceita transação válida (receita e despesa)', async () => {
    await assertSucceeds(create(tx()))
    await assertSucceeds(create(tx({ type: 'income', amount: 5000 })))
  })
  it.each([
    ['campo extra', tx({ isAdmin: true })],
    ['campo ausente', (() => { const t: Record<string, unknown> = tx(); delete t.category; return t })()],
    ['tipo inválido', tx({ type: 'transfer' })],
    ['valor zero', tx({ amount: 0 })],
    ['valor negativo', tx({ amount: -10 })],
    ['valor absurdo', tx({ amount: 1e15 })],
    ['valor como texto', tx({ amount: '100' })],
    ['descrição vazia', tx({ description: '' })],
    ['descrição gigante', tx({ description: 'x'.repeat(121) })],
    ['categoria gigante', tx({ category: 'x'.repeat(41) })],
    ['data inválida', tx({ date: '03/12/2026' })],
    ['data como número', tx({ date: 20261203 })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })

  it('valida também em atualização e permite excluir', async () => {
    const ref = doc(alice(), 'users/alice/transactions/t1')
    await assertSucceeds(setDoc(ref, tx()))
    await assertSucceeds(updateDoc(ref, { amount: 99 }))
    await assertFails(updateDoc(ref, { amount: -1 }))
    await assertFails(updateDoc(ref, { extra: 'x' }))
    await assertSucceeds(deleteDoc(ref))
  })
})

describe('validação de investimentos', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/investments'), data as never)

  it('aceita investimento válido de cada classe', async () => {
    for (const assetClass of ['stock', 'fii', 'fixed-income', 'crypto', 'other']) await assertSucceeds(create(inv({ assetClass })))
  })
  it.each([
    ['classe inválida', inv({ assetClass: 'forex' })],
    ['quantidade zero', inv({ quantity: 0 })],
    ['preço negativo', inv({ averagePrice: -5 })],
    ['ticker curto', inv({ ticker: 'A' })],
    ['ticker longo', inv({ ticker: 'ABCDEFGHIJKLM' })],
    ['campo extra', inv({ owner: 'bob' })],
    ['data inválida', inv({ purchaseDate: 'ontem' })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })
})
