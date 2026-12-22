// @vitest-environment node
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, collection, addDoc, getDocs, serverTimestamp, Timestamp } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { ASSET_CLASSES, DIVIDEND_KINDS, dividendSchema, INDEXERS, investmentSchema, MAX_FX, MAX_TICKER, MAX_VALUE, RATE_LIMITS, toInvestmentData } from '../src/features/investments/schema'
import { priceId, assetKey } from '../src/db'
import { ACCOUNT_KINDS, accountSchema, MAX_ACCOUNT_NAME, MAX_BALANCE, transferSchema } from '../src/features/accounts/schema'
import { categorySchema, MAX_CATEGORY_NAME } from '../src/features/categories/schema'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../src/features/transactions/categories'
import { MAX_AMOUNT, MAX_CATEGORY, MAX_DESCRIPTION, transactionSchema } from '../src/features/transactions/schema'
import { MAX_INSTALLMENTS, planInstallments } from '../src/features/transactions/installments'
import { MAX_TAG, MAX_TAGS } from '../src/features/transactions/tags'
import { budgetSchema, goalSchema, MAX_GOAL_NAME } from '../src/features/planning/schema'
import { recurringSchema } from '../src/features/recurring/schema'
import { planGeneration } from '../src/features/recurring/schedule'
import { parseStatement } from '../src/features/import/parse'
import { buildPreview, toTransactions } from '../src/features/import/preview'
import { importRuleSchema, MAX_PATTERN } from '../src/features/import/schema'
import { LEGAL_VERSION } from '../src/features/legal/legalVersion'
import {
  closeHouseholdOps, commitOps, createHouseholdOps, inviteDoc, inviteOps, joinOps, leaveOps, MAX_HOUSEHOLD_NAME, MAX_MEMBER_NAME,
  memberDoc, membershipDoc, renameOps, type WriteOp,
} from '../src/features/households/plan'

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
const acc = (over: Record<string, unknown> = {}) => ({ name: 'Nubank', kind: 'credit-card', currency: 'BRL', initialBalance: 0, closingDay: 10, dueDay: 17, creditLimit: 5000, ...over })
const trf = (over: Record<string, unknown> = {}) => ({ fromAccountId: 'a1', toAccountId: 'a2', amount: 100, date: '2026-12-05', ...over })
const cat = (over: Record<string, unknown> = {}) => ({ name: 'Pets', kind: 'expense', ...over })
const rec = (over: Record<string, unknown> = {}) => ({ type: 'expense', description: 'Aluguel', amount: 1500, category: 'Moradia', frequency: 'monthly', startDate: '2026-01-05', ...over })
const bud = (over: Record<string, unknown> = {}) => ({ category: 'Alimentação', limit: 800, ...over })
const goal = (over: Record<string, unknown> = {}) => ({ name: 'Reserva de emergência', targetAmount: 30_000, ...over })
const irule = (over: Record<string, unknown> = {}) => ({ pattern: 'uber', category: 'Transporte', type: 'expense', ...over })
const inv = (over: Record<string, unknown> = {}) => ({ ticker: 'PETR4', assetClass: 'stock', quantity: 10, averagePrice: 38.2, purchaseDate: '2026-12-01', ...over })
const dvd = (over: Record<string, unknown> = {}) => ({ ticker: 'ITUB4', kind: 'dividend', amount: 52.3, date: '2026-12-01', ...over })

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
  it('casa compartilhada de que não é membro continua negada', async () => {
    await assertFails(setDoc(doc(alice(), 'households/h1/transactions/t1'), tx()))
    await assertFails(getDoc(doc(alice(), 'households/h1/transactions/t1')))
  })
})

describe('carimbos de data (createdAt / updatedAt)', () => {
  const ref = () => doc(alice(), 'users/alice/transactions/t1')

  it('aceita os carimbos do servidor na criação e na atualização', async () => {
    await assertSucceeds(addDoc(collection(alice(), 'users/alice/transactions'), { ...tx(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() } as never))
    await assertSucceeds(setDoc(ref(), { ...tx(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() } as never))
    await assertSucceeds(updateDoc(ref(), { amount: 10, updatedAt: serverTimestamp() }))
  })
  it('recusa uma data forjada pelo cliente', async () => {
    await assertFails(setDoc(ref(), { ...tx(), createdAt: Timestamp.fromMillis(0) } as never))
    await assertFails(setDoc(ref(), { ...tx(), updatedAt: Timestamp.fromDate(new Date('2020-01-01')) } as never))
    await assertFails(setDoc(ref(), { ...tx(), createdAt: '2026-12-01' } as never))
  })
  it('createdAt nunca muda depois de gravado', async () => {
    await assertSucceeds(setDoc(ref(), { ...tx(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() } as never))
    await assertFails(updateDoc(ref(), { createdAt: serverTimestamp() }))
    await assertFails(updateDoc(ref(), { createdAt: Timestamp.fromMillis(1) }))
  })
  it('documento antigo (sem createdAt) não ganha um createdAt depois', async () => {
    await assertSucceeds(setDoc(ref(), tx()))
    await assertFails(updateDoc(ref(), { createdAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(ref(), { amount: 77, updatedAt: serverTimestamp() }))
  })
  it('upsert (merge) funciona para criar e para atualizar sem apagar o createdAt', async () => {
    await assertSucceeds(setDoc(ref(), { ...tx(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() } as never))
    await assertSucceeds(setDoc(ref(), { ...tx({ amount: 5 }), updatedAt: serverTimestamp() } as never, { merge: true }))
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/transactions/t2'), { ...tx(), updatedAt: serverTimestamp() } as never, { merge: true }))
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

describe('lançamentos com conta', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/transactions'), data as never)
  it('aceita um accountId texto', async () => { await assertSucceeds(create(tx({ accountId: 'abc123' }))) })
  it.each([
    ['accountId vazio', tx({ accountId: '' })],
    ['accountId número', tx({ accountId: 5 })],
    ['accountId gigante', tx({ accountId: 'x'.repeat(61) })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })
})

describe('tags dos lançamentos', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/transactions'), data as never)
  const many = (n: number, size = 5) => Array.from({ length: n }, (_, i) => `${i}`.padEnd(size, 'x'))

  it('aceita sem tags, lista vazia, 1 tag, 10 tags e tags de 24 caracteres', async () => {
    await assertSucceeds(create(tx()))
    await assertSucceeds(create(tx({ tags: [] })))
    await assertSucceeds(create(tx({ tags: ['viagem'] })))
    await assertSucceeds(create(tx({ tags: many(10) })))
    await assertSucceeds(create(tx({ tags: ['x'.repeat(24)] })))
  })
  it.each([
    ['11 tags', tx({ tags: many(11) })],
    ['tag vazia', tx({ tags: [''] })],
    ['tag de 25 caracteres', tx({ tags: ['x'.repeat(25)] })],
    ['tag longa na última posição', tx({ tags: [...many(9), 'x'.repeat(25)] })],
    ['tag que não é texto', tx({ tags: ['ok', 5] })],
    ['tags como texto', tx({ tags: 'viagem' })],
    ['tags como mapa', tx({ tags: { a: 'b' } })],
    ['tags nulas', tx({ tags: null })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })

  it('atualiza e apaga as tags de um lançamento existente', async () => {
    const ref = doc(alice(), 'users/alice/transactions/t1')
    await assertSucceeds(setDoc(ref, tx({ tags: ['a'] })))
    await assertSucceeds(updateDoc(ref, { tags: ['a', 'b'] }))
    await assertFails(updateDoc(ref, { tags: many(11) }))
  })
})

describe('validação de categorias personalizadas', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/categories'), data as never)

  it('aceita despesa, receita, arquivada e nome no limite das regras', async () => {
    await assertSucceeds(create(cat()))
    await assertSucceeds(create(cat({ kind: 'income', name: 'Bônus' })))
    await assertSucceeds(create(cat({ archived: true })))
    await assertSucceeds(create(cat({ name: 'x'.repeat(40) })))
  })
  it.each([
    ['nome vazio', cat({ name: '' })],
    ['nome gigante', cat({ name: 'x'.repeat(41) })],
    ['tipo inválido', cat({ kind: 'transfer' })],
    ['sem tipo', { name: 'Pets' }],
    ['sem nome', { kind: 'expense' }],
    ['arquivada como texto', cat({ archived: 'sim' })],
    ['campo extra', cat({ color: 'red' })],
    ['nome como número', cat({ name: 5 })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })

  it('só o dono acessa e pode arquivar, renomear e apagar', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'users/alice/categories/c1'), cat()) })
    await assertFails(getDoc(doc(bob(), 'users/alice/categories/c1')))
    await assertFails(updateDoc(doc(bob(), 'users/alice/categories/c1'), { archived: true }))
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/categories/c1'), { archived: true }))
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/categories/c1'), { name: 'Animais' }))
    await assertSucceeds(deleteDoc(doc(alice(), 'users/alice/categories/c1')))
  })
})

describe('lançamentos parcelados e criados por recorrência', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/transactions'), data as never)
  const inst = (over: Record<string, unknown> = {}) => ({ group: 'g1', index: 2, total: 6, ...over })

  it('aceita parcela e referência à recorrência', async () => {
    await assertSucceeds(create(tx({ installment: inst() })))
    await assertSucceeds(create(tx({ installment: inst({ index: 120, total: 120 }) })))
    await assertSucceeds(create(tx({ installment: inst({ index: 1, total: 2 }) })))
    await assertSucceeds(create(tx({ recurringId: 'abc123' })))
  })
  it.each([
    ['parcela única (total 1)', tx({ installment: inst({ index: 1, total: 1 }) })],
    ['mais de 120 parcelas', tx({ installment: inst({ index: 1, total: 121 }) })],
    ['índice zero', tx({ installment: inst({ index: 0 }) })],
    ['índice maior que o total', tx({ installment: inst({ index: 7 }) })],
    ['índice fracionado', tx({ installment: inst({ index: 1.5 }) })],
    ['índice como texto', tx({ installment: inst({ index: '2' }) })],
    ['grupo vazio', tx({ installment: inst({ group: '' }) })],
    ['grupo gigante', tx({ installment: inst({ group: 'x'.repeat(61) }) })],
    ['campo extra na parcela', tx({ installment: inst({ extra: 1 }) })],
    ['parcela sem total', tx({ installment: { group: 'g', index: 1 } })],
    ['parcela que não é mapa', tx({ installment: 3 })],
    ['recurringId vazio', tx({ recurringId: '' })],
    ['recurringId número', tx({ recurringId: 5 })],
    ['recurringId gigante', tx({ recurringId: 'x'.repeat(61) })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })
})

describe('validação de recorrências', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/recurring'), data as never)

  it('aceita cada frequência e os campos opcionais', async () => {
    for (const frequency of ['weekly', 'monthly', 'yearly']) await assertSucceeds(create(rec({ frequency })))
    await assertSucceeds(create(rec({ type: 'income', accountId: 'a1', tags: ['casa'], endDate: '2026-12-05', paused: true, generatedThrough: '2026-03-05' })))
    await assertSucceeds(create(rec({ endDate: '2026-01-05' }))) // termina no mesmo dia em que começa
  })
  it.each([
    ['frequência inválida', rec({ frequency: 'daily' })],
    ['sem data de início', (() => { const r: Record<string, unknown> = rec(); delete r.startDate; return r })()],
    ['início inválido', rec({ startDate: '05/01/2026' })],
    ['fim antes do início', rec({ endDate: '2026-01-04' })],
    ['fim inválido', rec({ endDate: 'nunca' })],
    ['generatedThrough inválido', rec({ generatedThrough: 'ontem' })],
    ['pausada como texto', rec({ paused: 'sim' })],
    ['valor zero', rec({ amount: 0 })],
    ['descrição vazia', rec({ description: '' })],
    ['descrição gigante', rec({ description: 'x'.repeat(121) })],
    ['categoria gigante', rec({ category: 'x'.repeat(41) })],
    ['tipo inválido', rec({ type: 'transfer' })],
    ['11 tags', rec({ tags: Array.from({ length: 11 }, (_, i) => `t${i}`) })],
    ['campo extra', rec({ isAdmin: true })],
    ['campo da transação (date)', rec({ date: '2026-01-05' })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })

  const seed = () => env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'users/alice/recurring/r1'), rec()) })
  it('outro usuário não lê nem altera', async () => {
    await seed()
    await assertFails(getDoc(doc(bob(), 'users/alice/recurring/r1')))
    await assertFails(updateDoc(doc(bob(), 'users/alice/recurring/r1'), { paused: true }))
  })
  it('o dono avança o generatedThrough (com carimbo) e pausa', async () => {
    await seed()
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/recurring/r1'), { generatedThrough: '2026-03-05', updatedAt: serverTimestamp() }))
    // depois do primeiro carimbo, toda atualização precisa renovar o updatedAt (o app sempre faz isso)
    await assertFails(updateDoc(doc(alice(), 'users/alice/recurring/r1'), { paused: true }))
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/recurring/r1'), { paused: true, updatedAt: serverTimestamp() }))
  })
  it('a atualização continua validada (fim antes do início é recusado)', async () => {
    await seed()
    await assertFails(updateDoc(doc(alice(), 'users/alice/recurring/r1'), { endDate: '2025-01-01' }))
  })
})

describe('validação de orçamentos', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/budgets'), data as never)
  it('aceita categoria e limite', async () => { await assertSucceeds(create(bud())); await assertSucceeds(create(bud({ limit: 0.01 }))) })
  it.each([
    ['limite zero', bud({ limit: 0 })],
    ['limite negativo', bud({ limit: -5 })],
    ['limite como texto', bud({ limit: '800' })],
    ['limite absurdo', bud({ limit: 1e12 })],
    ['categoria vazia', bud({ category: '' })],
    ['categoria gigante', bud({ category: 'x'.repeat(41) })],
    ['sem limite', { category: 'Lazer' }],
    ['campo extra', bud({ month: '2026-12' })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })
  it('só o dono acessa', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'users/alice/budgets/b1'), bud()) })
    await assertFails(getDoc(doc(bob(), 'users/alice/budgets/b1')))
    await assertFails(updateDoc(doc(bob(), 'users/alice/budgets/b1'), { limit: 1 }))
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/budgets/b1'), { limit: 900 }))
  })
})

describe('validação de metas', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/goals'), data as never)
  it('aceita meta mínima e completa', async () => {
    await assertSucceeds(create(goal()))
    await assertSucceeds(create(goal({ targetDate: '2028-06-30', savedAmount: 0, accountId: 'a1', annualReturnPct: 6.5 })))
    await assertSucceeds(create(goal({ annualReturnPct: 0 })))
    await assertSucceeds(create(goal({ annualReturnPct: 100 })))
  })
  it.each([
    ['valor da meta zero', goal({ targetAmount: 0 })],
    ['nome vazio', goal({ name: '' })],
    ['nome gigante', goal({ name: 'x'.repeat(61) })],
    ['prazo inválido', goal({ targetDate: 'em breve' })],
    ['guardado negativo', goal({ savedAmount: -1 })],
    ['rendimento negativo', goal({ annualReturnPct: -1 })],
    ['rendimento acima de 100', goal({ annualReturnPct: 101 })],
    ['rendimento como texto', goal({ annualReturnPct: '6' })],
    ['conta vazia', goal({ accountId: '' })],
    ['campo extra', goal({ owner: 'bob' })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })
})

describe('validação de contas', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/accounts'), data as never)

  it('aceita cada tipo de conta, saldo negativo e campos opcionais ausentes', async () => {
    for (const kind of ['checking', 'savings', 'cash', 'credit-card', 'other']) await assertSucceeds(create(acc({ kind })))
    await assertSucceeds(create({ name: 'Carteira', kind: 'cash', currency: 'USD', initialBalance: -150.5 }))
    await assertSucceeds(create(acc({ archived: true })))
  })
  it.each([
    ['tipo inválido', acc({ kind: 'crypto-wallet' })],
    ['moeda inválida', acc({ currency: 'GBP' })],
    ['nome vazio', acc({ name: '' })],
    ['nome gigante', acc({ name: 'x'.repeat(41) })],
    ['saldo ausente', (() => { const a: Record<string, unknown> = acc(); delete a.initialBalance; return a })()],
    ['saldo como texto', acc({ initialBalance: '10' })],
    ['saldo absurdo', acc({ initialBalance: 1e13 })],
    ['dia de fechamento 0', acc({ closingDay: 0 })],
    ['dia de vencimento 32', acc({ dueDay: 32 })],
    ['dia fracionado', acc({ closingDay: 10.5 })],
    ['dia como texto', acc({ closingDay: '10' })],
    ['limite negativo', acc({ creditLimit: -1 })],
    ['arquivada como texto', acc({ archived: 'sim' })],
    ['campo extra', acc({ owner: 'bob' })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })

  it('outro usuário não lê nem altera', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'users/alice/accounts/a1'), acc()) })
    await assertFails(getDoc(doc(bob(), 'users/alice/accounts/a1')))
    await assertFails(updateDoc(doc(bob(), 'users/alice/accounts/a1'), { name: 'Hack' }))
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/accounts/a1'), { archived: true }))
  })
})

describe('validação de transferências', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/transfers'), data as never)

  it('aceita transferência simples, entre moedas e com descrição', async () => {
    await assertSucceeds(create(trf()))
    await assertSucceeds(create(trf({ toAmount: 18.2 })))
    await assertSucceeds(create(trf({ description: 'Pagamento da fatura' })))
  })
  it.each([
    ['mesma conta de origem e destino', trf({ toAccountId: 'a1' })],
    ['valor zero', trf({ amount: 0 })],
    ['valor negativo', trf({ amount: -5 })],
    ['valor creditado zero', trf({ toAmount: 0 })],
    ['sem data', (() => { const t: Record<string, unknown> = trf(); delete t.date; return t })()],
    ['data inválida', trf({ date: '05/12/2026' })],
    ['origem vazia', trf({ fromAccountId: '' })],
    ['descrição vazia', trf({ description: '' })],
    ['campo extra', trf({ fee: 1 })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })
})

describe('validação de investimentos', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/investments'), data as never)

  it('aceita investimento válido de cada classe (exterior com a cotação do dólar)', async () => {
    for (const assetClass of ['stock', 'fii', 'fixed-income', 'crypto', 'other']) await assertSucceeds(create(inv({ assetClass })))
    await assertSucceeds(create(inv({ assetClass: 'foreign', ticker: 'VOO', fxRate: 5.43 })))
  })
  it('aceita vendas, taxas e renda fixa com indexador', async () => {
    await assertSucceeds(create(inv({ kind: 'sell', fees: 4.9 })))
    await assertSucceeds(create(inv({ kind: 'buy', fees: 0 })))
    await assertSucceeds(create(inv({ assetClass: 'fixed-income', ticker: 'CDB Banco X 110% CDI 2028', indexer: 'cdi', rate: 110, maturityDate: '2028-01-03', taxExempt: false })))
    await assertSucceeds(create(inv({ assetClass: 'fixed-income', ticker: 'Tesouro IPCA+ 2035', indexer: 'ipca', rate: -0.5 })))
  })
  it.each([
    ['classe inválida', inv({ assetClass: 'forex' })],
    ['quantidade zero', inv({ quantity: 0 })],
    ['preço negativo', inv({ averagePrice: -5 })],
    ['ticker curto', inv({ ticker: 'A' })],
    ['ticker longo', inv({ ticker: 'X'.repeat(41) })],
    ['campo extra', inv({ owner: 'bob' })],
    ['data inválida', inv({ purchaseDate: 'ontem' })],
    ['tipo de operação inválido', inv({ kind: 'short' })],
    ['taxa negativa', inv({ fees: -1 })],
    ['exterior sem dólar', inv({ assetClass: 'foreign', ticker: 'VOO' })],
    ['dólar fora do exterior', inv({ fxRate: 5 })],
    ['dólar absurdo', inv({ assetClass: 'foreign', ticker: 'VOO', fxRate: 1000 })],
    ['indexador fora da renda fixa', inv({ indexer: 'cdi', rate: 100 })],
    ['indexador desconhecido', inv({ assetClass: 'fixed-income', ticker: 'CDB', indexer: 'igpm' })],
    ['taxa absurda', inv({ assetClass: 'fixed-income', ticker: 'CDB', indexer: 'pre', rate: 5000 })],
    ['vencimento inválido', inv({ assetClass: 'fixed-income', ticker: 'CDB', maturityDate: '2028' })],
    ['isenção não booleana', inv({ assetClass: 'fixed-income', ticker: 'LCA', taxExempt: 'sim' })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })
})

describe('proventos, preços informados e fotografias da carteira', () => {
  const createDiv = (data: unknown) => addDoc(collection(alice(), 'users/alice/dividends'), data as never)
  const price = (id: string, data: unknown) => setDoc(doc(alice(), `users/alice/prices/${id}`), data as never)
  const snap = (id: string, data: unknown) => setDoc(doc(alice(), `users/alice/snapshots/${id}`), data as never)

  it('provento válido de cada tipo, com e sem IR retido', async () => {
    for (const kind of DIVIDEND_KINDS) await assertSucceeds(createDiv(dvd({ kind })))
    await assertSucceeds(createDiv(dvd({ kind: 'jcp', amount: 85, withheld: 15 })))
  })
  it.each([
    ['tipo inválido', dvd({ kind: 'bonus' })],
    ['valor zero', dvd({ amount: 0 })],
    ['IR negativo', dvd({ withheld: -1 })],
    ['sem data', dvd({ date: undefined })],
    ['campo extra', dvd({ assetClass: 'stock' })],
  ])('provento: rejeita %s', async (_n, data) => {
    await assertFails(createDiv(Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined))))
  })
  it('proventos são pessoais: não existem numa casa compartilhada nem para outro usuário', async () => {
    await assertFails(addDoc(collection(alice(), 'households/h1/dividends'), dvd() as never))
    await assertFails(addDoc(collection(bob(), 'users/alice/dividends'), dvd() as never))
  })

  it('preço informado: id do código do ativo (inclusive com "/" codificada)', async () => {
    await assertSucceeds(price(priceId(assetKey('fixed-income', 'LCA 12/2027')), { price: 1050.3, date: '2026-12-10' }))
    await assertSucceeds(price(priceId(assetKey('foreign', 'VOO')), { price: 512.34, date: '2026-12-10' }))
    await assertFails(price('x'.repeat(201), { price: 1, date: '2026-12-10' }))
    await assertFails(price('a', { price: 0, date: '2026-12-10' }))
    await assertFails(price('a', { price: 1 }))
    await assertFails(price('a', { price: 1, date: '2026-12-10', currency: 'USD' }))
  })

  it('fotografia mensal: id é o mês e a data precisa ser desse mês', async () => {
    await assertSucceeds(snap('2026-12', { cost: 1000, value: 1100.5, date: '2026-12-16' }))
    await assertSucceeds(snap('2026-11', { cost: 0, value: 0, date: '2026-11-30' }))
    await assertFails(snap('2026-13', { cost: 1, value: 1, date: '2026-13-01' }))
    await assertFails(snap('dezembro', { cost: 1, value: 1, date: '2026-12-16' }))
    await assertFails(snap('2026-12', { cost: 1, value: 1, date: '2026-11-30' }))
    await assertFails(snap('2026-12', { cost: -1, value: 1, date: '2026-12-16' }))
    await assertFails(snap('2026-12', { cost: 1, value: 1, date: '2026-12-16', extra: true }))
  })
  it('a fotografia do mês pode ser regravada (merge com carimbo de atualização)', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/snapshots/2026-12'), { cost: 1000, value: 1100, date: '2026-12-15', updatedAt: serverTimestamp() }, { merge: true }))
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/snapshots/2026-12'), { cost: 1000, value: 1200, date: '2026-12-16', updatedAt: serverTimestamp() }, { merge: true }))
  })
})

describe('aceite dos termos (LGPD)', () => {
  const consent = (db: never, uid: string, id: string, data: Record<string, unknown>) => setDoc(doc(db, `users/${uid}/consents/${id}`), data as never)
  const stamped = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp() })

  it('grava o aceite da versão com a hora do servidor', async () => {
    await assertSucceeds(consent(alice(), 'alice', LEGAL_VERSION, stamped()))
    await assertSucceeds(getDoc(doc(alice(), `users/alice/consents/${LEGAL_VERSION}`)))
  })
  it('exige a hora do servidor, id de versão e nada além das datas', async () => {
    await assertFails(consent(alice(), 'alice', LEGAL_VERSION, {}))
    await assertFails(consent(alice(), 'alice', LEGAL_VERSION, { createdAt: Timestamp.fromDate(new Date('2020-01-01')) }))
    await assertFails(consent(alice(), 'alice', 'versao-1', stamped()))
    await assertFails(consent(alice(), 'alice', LEGAL_VERSION, { ...stamped(), ip: '1.2.3.4' }))
  })
  it('o aceite não pode ser regravado com outra data, mas pode ser apagado com a conta', async () => {
    await assertSucceeds(consent(alice(), 'alice', LEGAL_VERSION, stamped()))
    await assertFails(consent(alice(), 'alice', LEGAL_VERSION, stamped()))
    await assertSucceeds(deleteDoc(doc(alice(), `users/alice/consents/${LEGAL_VERSION}`)))
  })
  it('é pessoal: outro usuário não lê nem grava, e não existe numa casa', async () => {
    await assertSucceeds(consent(alice(), 'alice', LEGAL_VERSION, stamped()))
    await assertFails(getDoc(doc(bob(), `users/alice/consents/${LEGAL_VERSION}`)))
    await assertFails(consent(bob(), 'alice', '2027-01-01', stamped()))
    await assertFails(consent(alice(), 'bob', LEGAL_VERSION, stamped()))
    await assertFails(setDoc(doc(alice(), `households/h1/consents/${LEGAL_VERSION}`), stamped() as never))
  })
})

describe('favoritos do mercado (watchlist)', () => {
  const watch = (db: never, uid: string, id: string, data: Record<string, unknown>) => setDoc(doc(db, `users/${uid}/watchlist/${id}`), data as never)
  const stamped = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp() })

  it('favorita um ativo pelo código, com ou sem preço-alvo, e remove o alvo depois', async () => {
    await assertSucceeds(watch(alice(), 'alice', 'PETR4', stamped()))
    await assertSucceeds(watch(alice(), 'alice', 'HGLG11', { ...stamped(), target: 150, direction: 'below' }))
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/watchlist/PETR4'), { target: 50, direction: 'above', updatedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/watchlist/PETR4'), { target: deleteField(), direction: deleteField(), updatedAt: serverTimestamp() }))
    await assertSucceeds(deleteDoc(doc(alice(), 'users/alice/watchlist/HGLG11')))
  })
  it('recusa código inválido, alvo sem sentido (ou o contrário), sentido desconhecido, alvo zerado e campos extras', async () => {
    await assertFails(watch(alice(), 'alice', 'petr4', stamped()))
    await assertFails(watch(alice(), 'alice', 'PE', stamped()))
    await assertFails(watch(alice(), 'alice', 'PETR4', { ...stamped(), target: 50 }))
    await assertFails(watch(alice(), 'alice', 'PETR4', { ...stamped(), direction: 'above' }))
    await assertFails(watch(alice(), 'alice', 'PETR4', { ...stamped(), target: 50, direction: 'sideways' }))
    await assertFails(watch(alice(), 'alice', 'PETR4', { ...stamped(), target: 0, direction: 'above' }))
    await assertFails(watch(alice(), 'alice', 'PETR4', { ...stamped(), note: 'x' }))
  })
  it('é pessoal: outro usuário não lê nem grava, e não existe numa casa', async () => {
    await assertSucceeds(watch(alice(), 'alice', 'PETR4', stamped()))
    await assertFails(getDoc(doc(bob(), 'users/alice/watchlist/PETR4')))
    await assertFails(watch(bob(), 'alice', 'VALE3', stamped()))
    await assertFails(setDoc(doc(alice(), 'households/h1/watchlist/PETR4'), stamped() as never))
  })
})

// As gravações do app são otimistas: o lançamento aparece na tela antes de o servidor responder. Se um
// formulário aceitasse algo que estas regras recusam, o item apareceria e depois sumiria. Estes testes
// cobrem os limites dos schemas (src/features/*/schema.ts) contra as regras de verdade: o que o
// formulário aceita, o servidor também precisa aceitar. (O contrário não vale: o formulário é mais rígido.)
describe('paridade com os formulários', () => {
  const createTx = (data: unknown) => addDoc(collection(alice(), 'users/alice/transactions'), data as never)
  const createInv = (data: unknown) => addDoc(collection(alice(), 'users/alice/investments'), data as never)

  const txCases: [string, Record<string, unknown>][] = [
    ['descrição mínima', { description: 'ab' }],
    ['descrição no limite', { description: 'x'.repeat(MAX_DESCRIPTION) }],
    ['valor mínimo', { amount: 0.01 }],
    ['valor máximo', { amount: MAX_AMOUNT }],
    ['categoria no limite', { category: 'x'.repeat(MAX_CATEGORY) }],
    ['data em ano bissexto', { date: '2028-02-29' }],
    ...EXPENSE_CATEGORIES.map((category): [string, Record<string, unknown>] => [`despesa em ${category}`, { category }]),
    ...INCOME_CATEGORIES.map((category): [string, Record<string, unknown>] => [`receita em ${category}`, { type: 'income', category }]),
  ]
  it.each(txCases)('transação: %s', async (_name, over) => {
    const data = tx(over)
    expect(transactionSchema.safeParse(data).success, 'o formulário deveria aceitar este caso').toBe(true)
    await assertSucceeds(createTx(data))
  })

  const invCases: [string, Record<string, unknown>][] = [
    ['código da B3 no limite', { ticker: 'ABCDE12345' }],
    ['fração mínima', { quantity: 0.00000001 }],
    ['quantidade máxima', { quantity: MAX_VALUE }],
    ['preço máximo', { averagePrice: MAX_VALUE }],
    ['preço com 4 casas', { averagePrice: 38.4567 }],
    ['cripto com símbolo curto', { ticker: 'BTC', assetClass: 'crypto' }],
    ['renda fixa com nome no limite', { ticker: 'X'.repeat(MAX_TICKER), assetClass: 'fixed-income' }],
    ['venda com taxas', { kind: 'sell', fees: MAX_VALUE }],
    ['exterior com dólar no limite', { ticker: 'BRK.B', assetClass: 'foreign', fxRate: MAX_FX }],
    ...ASSET_CLASSES.filter((c) => c !== 'foreign').map((assetClass): [string, Record<string, unknown>] => [`classe ${assetClass}`, { assetClass, ticker: assetClass === 'crypto' ? 'BTC' : 'PETR4' }]),
    ...INDEXERS.flatMap((indexer): [string, Record<string, unknown>][] => [RATE_LIMITS[indexer].min, RATE_LIMITS[indexer].max].map((rate) =>
      [`renda fixa ${indexer} a ${rate}`, { ticker: 'Título', assetClass: 'fixed-income', indexer, rate, maturityDate: '2030-01-02', taxExempt: true }])),
  ]
  it.each(invCases)('investimento: %s', async (_name, over) => {
    const form = investmentSchema.safeParse({ kind: 'buy', ...inv(over) })
    expect(form.success, 'o formulário deveria aceitar este caso').toBe(true)
    // grava exatamente o que o app gravaria a partir do formulário
    const data = Object.fromEntries(Object.entries(toInvestmentData(form.data!)).filter(([, v]) => v !== undefined))
    await assertSucceeds(createInv(data))
  })

  const createDiv = (data: unknown) => addDoc(collection(alice(), 'users/alice/dividends'), data as never)
  it.each([
    ['valor mínimo', { amount: 0.01 }],
    ['valor máximo', { amount: MAX_AMOUNT, withheld: MAX_AMOUNT }],
    ['nome no limite', { ticker: 'X'.repeat(MAX_TICKER) }],
    ...DIVIDEND_KINDS.map((kind): [string, Record<string, unknown>] => [`tipo ${kind}`, { kind }]),
  ])('provento: %s', async (_name, over) => {
    const data = dvd(over)
    expect(dividendSchema.safeParse(data).success, 'o formulário deveria aceitar este caso').toBe(true)
    await assertSucceeds(createDiv(data))
  })

  it('um passo além dos limites o formulário recusa (e as regras também)', async () => {
    for (const over of [{ description: 'x'.repeat(MAX_DESCRIPTION + 1) }, { category: 'x'.repeat(MAX_CATEGORY + 1) }, { amount: MAX_AMOUNT * 2 }]) {
      expect(transactionSchema.safeParse(tx(over)).success).toBe(false)
      await assertFails(createTx(tx(over)))
    }
    for (const over of [{ ticker: 'X'.repeat(MAX_TICKER + 1), assetClass: 'other' }, { quantity: MAX_VALUE * 2 }, { averagePrice: MAX_VALUE * 2 }]) {
      expect(investmentSchema.safeParse({ kind: 'buy', ...inv(over) }).success).toBe(false)
      await assertFails(createInv(inv(over)))
    }
  })

  const createAcc = (data: unknown) => addDoc(collection(alice(), 'users/alice/accounts'), data as never)
  const createTrf = (data: unknown) => addDoc(collection(alice(), 'users/alice/transfers'), data as never)

  const accCases: [string, Record<string, unknown>][] = [
    ['nome no limite', { name: 'x'.repeat(MAX_ACCOUNT_NAME) }],
    ['saldo máximo', { initialBalance: MAX_BALANCE }],
    ['saldo mínimo', { initialBalance: -MAX_BALANCE }],
    ['dias 1 e 31', { closingDay: 1, dueDay: 31 }],
    ['limite zero', { creditLimit: 0 }],
    ...ACCOUNT_KINDS.map((kind): [string, Record<string, unknown>] => [`tipo ${kind}`, kind === 'credit-card' ? { kind } : { kind, closingDay: undefined, dueDay: undefined, creditLimit: undefined }]),
  ]
  it.each(accCases)('conta: %s', async (_name, over) => {
    const data = Object.fromEntries(Object.entries(acc(over)).filter(([, v]) => v !== undefined))
    expect(accountSchema.safeParse(data).success, 'o formulário deveria aceitar este caso').toBe(true)
    await assertSucceeds(createAcc(data))
  })

  it('categoria personalizada: o que o formulário aceita, as regras aceitam', async () => {
    for (const over of [{ name: 'ab' }, { name: 'x'.repeat(MAX_CATEGORY_NAME) }, { kind: 'income' }]) {
      const data = cat(over)
      expect(categorySchema([]).safeParse(data).success, JSON.stringify(over)).toBe(true)
      await assertSucceeds(addDoc(collection(alice(), 'users/alice/categories'), data as never))
    }
    // e o nome de categoria que o formulário aceita cabe na categoria do lançamento (limite de 40)
    expect(MAX_CATEGORY_NAME).toBeLessThanOrEqual(MAX_CATEGORY)
  })
  it('tags: o limite do formulário é o das regras', async () => {
    const edge = { tags: Array.from({ length: MAX_TAGS }, () => 'x'.repeat(MAX_TAG)) }
    expect(transactionSchema.safeParse(tx(edge)).success).toBe(true)
    await assertSucceeds(createTx(tx(edge)))
    const over = { tags: Array.from({ length: MAX_TAGS + 1 }, () => 'x') }
    expect(transactionSchema.safeParse(tx(over)).success).toBe(false)
    await assertFails(createTx(tx(over)))
  })

  it('recorrência: o que o formulário aceita, as regras aceitam (e os lançamentos que ela gera também)', async () => {
    const createRec = (data: unknown) => addDoc(collection(alice(), 'users/alice/recurring'), data as never)
    for (const over of [
      { description: 'ab' }, { description: 'x'.repeat(MAX_DESCRIPTION) }, { amount: MAX_AMOUNT }, { amount: 0.01 },
      { category: 'x'.repeat(MAX_CATEGORY) }, { endDate: '2026-01-05' }, { tags: Array.from({ length: MAX_TAGS }, () => 'x'.repeat(MAX_TAG)) },
      { frequency: 'weekly' }, { frequency: 'yearly' }, { type: 'income' },
    ]) {
      const data = rec(over)
      expect(recurringSchema.safeParse(data).success, JSON.stringify(over)).toBe(true)
      await assertSucceeds(createRec(data))
    }
    // cada ocorrência que o app cria precisa passar nas regras de lançamento
    const plan = planGeneration([{ id: 'r1', ...rec({ accountId: 'a1', tags: ['casa'], frequency: 'weekly' }) } as never], '2026-02-10')
    expect(plan.transactions.length).toBeGreaterThan(5)
    for (const t of plan.transactions) await assertSucceeds(setDoc(doc(alice(), `users/alice/transactions/${t.id}`), t.data as never, { merge: true }))
  })
  it('parcelas: o maior parcelamento do formulário é aceito pelas regras', async () => {
    const plan = planInstallments(1000.01, '2026-01-31', MAX_INSTALLMENTS, 'grupo-de-teste')
    expect(plan).toHaveLength(MAX_INSTALLMENTS)
    for (const p of plan) await assertSucceeds(createTx(tx({ amount: p.amount, date: p.date, installment: p.installment })))
    expect(MAX_INSTALLMENTS).toBeLessThanOrEqual(120)
  })

  it('orçamentos e metas: o que o formulário aceita, as regras aceitam', async () => {
    for (const data of [bud({ limit: 0.01 }), bud({ limit: MAX_AMOUNT }), bud({ category: 'x'.repeat(MAX_CATEGORY) })]) {
      expect(budgetSchema.safeParse(data).success, JSON.stringify(data)).toBe(true)
      await assertSucceeds(addDoc(collection(alice(), 'users/alice/budgets'), data as never))
    }
    for (const data of [
      goal({ name: 'ab' }), goal({ name: 'x'.repeat(MAX_GOAL_NAME) }), goal({ targetAmount: MAX_AMOUNT }), goal({ targetAmount: 0.01 }),
      goal({ targetDate: '2028-02-29' }), goal({ savedAmount: 0 }), goal({ savedAmount: MAX_AMOUNT }), goal({ annualReturnPct: 100 }), goal({ annualReturnPct: 0 }),
      goal({ accountId: 'x'.repeat(60) }),
    ]) {
      expect(goalSchema.safeParse(data).success, JSON.stringify(data)).toBe(true)
      await assertSucceeds(addDoc(collection(alice(), 'users/alice/goals'), data as never))
    }
    // um passo além, o formulário recusa e as regras também
    for (const data of [goal({ name: 'x'.repeat(MAX_GOAL_NAME + 1) }), goal({ annualReturnPct: 101 }), goal({ savedAmount: -0.01 }), goal({ targetAmount: MAX_AMOUNT * 2 })]) {
      expect(goalSchema.safeParse(data).success, JSON.stringify(data)).toBe(false)
      await assertFails(addDoc(collection(alice(), 'users/alice/goals'), data as never))
    }
  })

  const schema = transferSchema(() => 'BRL')
  it.each([
    ['valor máximo', { amount: MAX_AMOUNT }],
    ['valor mínimo', { amount: 0.01 }],
    ['descrição no limite', { description: 'x'.repeat(MAX_DESCRIPTION) }],
  ] as [string, Record<string, unknown>][])('transferência: %s', async (_name, over) => {
    const data = trf(over)
    expect(schema.safeParse(data).success, 'o formulário deveria aceitar este caso').toBe(true)
    await assertSucceeds(createTrf(data))
  })
})

describe('validação de regras de categorização', () => {
  const create = (data: unknown) => addDoc(collection(alice(), 'users/alice/importRules'), data as never)

  it('aceita regra de despesa e de receita, com trecho e categoria no limite', async () => {
    await assertSucceeds(create(irule()))
    await assertSucceeds(create(irule({ type: 'income', category: 'Freelance' })))
    await assertSucceeds(create(irule({ pattern: 'x'.repeat(60), category: 'x'.repeat(40) })))
  })
  it.each([
    ['trecho vazio', irule({ pattern: '' })],
    ['trecho gigante', irule({ pattern: 'x'.repeat(61) })],
    ['categoria vazia', irule({ category: '' })],
    ['categoria gigante', irule({ category: 'x'.repeat(41) })],
    ['tipo inválido', irule({ type: 'transfer' })],
    ['sem tipo', { pattern: 'uber', category: 'Transporte' }],
    ['sem categoria', { pattern: 'uber', type: 'expense' }],
    ['campo extra', irule({ priority: 1 })],
  ])('rejeita %s', async (_n, data) => { await assertFails(create(data)) })

  it('só o dono acessa', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'users/alice/importRules/r1'), irule()) })
    await assertFails(getDoc(doc(bob(), 'users/alice/importRules/r1')))
    await assertFails(deleteDoc(doc(bob(), 'users/alice/importRules/r1')))
    await assertSucceeds(getDoc(doc(alice(), 'users/alice/importRules/r1')))
    await assertSucceeds(deleteDoc(doc(alice(), 'users/alice/importRules/r1')))
  })
})

describe('paridade da importação de extratos', () => {
  it('regra de categorização: o que o formulário aceita, as regras aceitam', async () => {
    for (const over of [{ pattern: 'ab' }, { pattern: 'x'.repeat(MAX_PATTERN) }, { category: 'x'.repeat(MAX_CATEGORY) }, { type: 'income', category: 'Freelance' }]) {
      const data = irule(over)
      expect(importRuleSchema([]).safeParse(data).success, JSON.stringify(over)).toBe(true)
      await assertSucceeds(addDoc(collection(alice(), 'users/alice/importRules'), data as never))
    }
    expect(importRuleSchema([]).safeParse(irule({ pattern: 'x'.repeat(MAX_PATTERN + 1) })).success).toBe(false)
    await assertFails(addDoc(collection(alice(), 'users/alice/importRules'), irule({ pattern: 'x'.repeat(MAX_PATTERN + 1) }) as never))
  })

  it('os lançamentos da prévia passam nas regras, e importar o mesmo arquivo de novo (merge) também', async () => {
    const csv = [
      'Data;Tipo;Categoria;Descrição;Valor;Tags',
      '01/12/2026;Despesa;Alimentação;X;-0,01;a b c d e f g h i j k l',
      `02/12/2026;Receita;Salário;${'y'.repeat(200)};999.999.999.999,99;`,
      `03/12/2026;Despesa;${'z'.repeat(40)};Mercado;-10,00;`,
      '03/12/2026;Despesa;;Mercado;-10,00;casa',
    ].join('\n')
    const parsed = parseStatement(csv)
    if (!parsed.ok) throw new Error(parsed.error)
    const preview = buildPreview(parsed.rows, { accountId: 'a1', invert: false, transactions: [], rules: [], history: new Map(), valid: () => true })
    const ops = toTransactions(preview, 'a1')
    expect(ops).toHaveLength(4)
    expect(new Set(ops.map((o) => o.id)).size).toBe(4)
    // como em workspaceCollection.bulk: id determinístico, merge e updatedAt do servidor
    const write = (op: (typeof ops)[number]) => setDoc(doc(alice(), `users/alice/transactions/${op.id}`), { ...op.data, updatedAt: serverTimestamp() } as never, { merge: true })
    for (const op of ops) await assertSucceeds(write(op))
    for (const op of ops) await assertSucceeds(write(op))
  })
})

describe('casa compartilhada', () => {
  const HID = 'casa-1'
  const CODE = 'convite-aleatorio-0001'
  const carol = () => env.authenticatedContext('carol').firestore() as never
  const commit = (db: never, ops: WriteOp[]) => commitOps(db, ops)
  const setupHouse = () => commit(alice(), createHouseholdOps('alice', HID, 'Casa da família', 'Alice'))
  const invite = (code = CODE) => commit(alice(), inviteOps('alice', HID, code, 'Casa da família'))
  const join = (db: never, uid: string, code = CODE) => commit(db, joinOps(uid, HID, code, 'Casa da família', uid))

  it('cria a casa com o dono no mesmo lote; sem o membro dono, não cria', async () => {
    await assertSucceeds(setupHouse())
    await assertSucceeds(getDoc(doc(alice(), `households/${HID}`)))
    await assertFails(setDoc(doc(bob(), 'households/casa-2'), { name: 'Sozinha', ownerId: 'bob' }))
    await assertFails(commit(bob(), createHouseholdOps('alice', 'casa-3', 'Em nome de outro', 'Bob')))
    await assertFails(commit(bob(), createHouseholdOps('bob', 'casa-4', 'x'.repeat(MAX_HOUSEHOLD_NAME + 1), 'Bob')))
    // ninguém vira dono de uma casa que já existe
    await assertFails(setDoc(doc(bob(), memberDoc(HID, 'bob')), { name: 'Bob', role: 'owner' }))
    await assertFails(commit(bob(), createHouseholdOps('bob', HID, 'Tomada', 'Bob')))
  })

  it('membros usam as coleções compartilhadas; quem não é membro, não; investimentos nunca entram na casa', async () => {
    await setupHouse()
    await assertSucceeds(setDoc(doc(alice(), `households/${HID}/transactions/t1`), tx()))
    await assertSucceeds(setDoc(doc(alice(), `households/${HID}/accounts/a1`), acc()))
    await assertFails(getDoc(doc(bob(), `households/${HID}/transactions/t1`)))
    await assertFails(getDocs(collection(bob(), `households/${HID}/transactions`)))
    await assertFails(setDoc(doc(bob(), `households/${HID}/transactions/t2`), tx()))
    await assertFails(getDoc(doc(bob(), `households/${HID}`)))
    await assertFails(setDoc(doc(alice(), `households/${HID}/investments/i1`), inv()))
    await assertFails(setDoc(doc(alice(), `households/${HID}/consents/${LEGAL_VERSION}`), { createdAt: serverTimestamp() }))
    // a validação de cada tipo continua valendo dentro da casa
    await assertFails(setDoc(doc(alice(), `households/${HID}/transactions/t3`), tx({ amount: -5 })))
  })

  it('convite: só o dono cria, vale até 7 dias, quem tem o código lê e ninguém de fora lista', async () => {
    await setupHouse()
    await assertSucceeds(invite())
    await assertSucceeds(getDoc(doc(bob(), inviteDoc(HID, CODE))))
    await assertFails(getDocs(collection(bob(), `households/${HID}/invites`)))
    await assertSucceeds(getDocs(collection(alice(), `households/${HID}/invites`)))
    await assertFails(commit(bob(), inviteOps('bob', HID, 'convite-do-bob-00001', 'Casa da família')))
    await assertFails(commit(alice(), inviteOps('alice', HID, 'curto', 'Casa da família')))
    await assertFails(commit(alice(), inviteOps('alice', HID, 'convite-validade-longa', 'Casa', Date.now() + 2 * 86_400_000)))
    await assertFails(setDoc(doc(alice(), inviteDoc(HID, 'convite-sem-validade1')), { householdName: 'Casa', createdBy: 'alice' }))
    // convites não se editam
    await assertFails(updateDoc(doc(alice(), inviteDoc(HID, CODE)), { householdName: 'Outra' }))
  })

  it('entrar com convite consome o convite; sem convite, vencido ou repetido, não entra', async () => {
    await setupHouse()
    await invite()
    await assertFails(setDoc(doc(bob(), memberDoc(HID, 'bob')), { name: 'Bob', role: 'member' }))
    await assertFails(commit(bob(), joinOps('bob', HID, 'convite-que-nao-existe', 'Casa', 'Bob')))
    // entrar sem consumir o convite também não vale
    await assertFails(commit(bob(), joinOps('bob', HID, CODE, 'Casa', 'Bob').filter((op) => !op.remove)))
    await assertSucceeds(join(bob(), 'bob'))
    expect((await getDoc(doc(alice(), inviteDoc(HID, CODE)))).exists()).toBe(false)
    await assertSucceeds(getDoc(doc(bob(), `households/${HID}`)))
    await assertSucceeds(setDoc(doc(bob(), `households/${HID}/transactions/t1`), tx()))
    await assertSucceeds(getDocs(collection(bob(), `households/${HID}/members`)))
    // o mesmo convite não serve para mais ninguém
    await assertFails(join(carol(), 'carol'))
    // membro que não é dono não vê nem revoga os convites pendentes da casa
    await invite('convite-pendente-00002')
    await assertFails(getDocs(collection(bob(), `households/${HID}/invites`)))
    await assertFails(deleteDoc(doc(bob(), inviteDoc(HID, 'convite-pendente-00002'))))
    await assertSucceeds(deleteDoc(doc(alice(), inviteDoc(HID, 'convite-pendente-00002'))))
    // convite vencido
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), inviteDoc(HID, 'convite-vencido-00001')), {
        householdName: 'Casa', createdBy: 'alice', expiresAt: Timestamp.fromMillis(Date.now() - 60_000),
      })
    })
    await assertFails(join(carol(), 'carol', 'convite-vencido-00001'))
    // ninguém entra com o nome no lugar do outro
    await invite('convite-aleatorio-0002')
    await assertFails(commit(carol(), joinOps('dave', HID, 'convite-aleatorio-0002', 'Casa', 'Dave')))
  })

  it('membro não muda de papel; muda só o próprio nome', async () => {
    await setupHouse()
    await invite()
    await join(bob(), 'bob')
    await assertFails(updateDoc(doc(bob(), memberDoc(HID, 'bob')), { role: 'owner', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(bob(), memberDoc(HID, 'alice')), { name: 'Hackeada', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(bob(), `households/${HID}`), { name: 'Minha agora', updatedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(doc(bob(), memberDoc(HID, 'bob')), { name: 'Roberto', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(bob(), memberDoc(HID, 'bob')), { name: 'x'.repeat(MAX_MEMBER_NAME + 1), updatedAt: serverTimestamp() }))
    // o dono renomeia a casa (e o próprio vínculo)
    await assertSucceeds(commit(alice(), renameOps('alice', HID, 'Apê')))
    await assertFails(commit(bob(), renameOps('bob', HID, 'Apê do Bob')))
  })

  it('membro sai; o dono remove membros mas só sai excluindo a casa; membro não remove ninguém', async () => {
    await setupHouse()
    await invite()
    await join(bob(), 'bob')
    await invite('convite-aleatorio-0003')
    await join(carol(), 'carol', 'convite-aleatorio-0003')
    await assertFails(deleteDoc(doc(bob(), memberDoc(HID, 'carol'))))
    await assertFails(deleteDoc(doc(bob(), memberDoc(HID, 'alice'))))
    await assertFails(commit(alice(), leaveOps('alice', HID)))
    await assertSucceeds(commit(bob(), leaveOps('bob', HID)))
    await assertFails(getDoc(doc(bob(), `households/${HID}/transactions/t1`)))
    await assertSucceeds(deleteDoc(doc(alice(), memberDoc(HID, 'carol'))))
    await assertFails(getDocs(collection(carol(), `households/${HID}/transactions`)))
    // removida, a pessoa ainda consegue ver que não é mais membro (para o app limpar o vínculo)
    await assertSucceeds(getDoc(doc(carol(), memberDoc(HID, 'carol'))))
    await assertSucceeds(deleteDoc(doc(carol(), membershipDoc('carol', HID))))
  })

  it('excluir a casa: o dono apaga dados, convites, membros e a casa; depois ninguém acessa', async () => {
    await setupHouse()
    await invite()
    await join(bob(), 'bob')
    await invite('convite-pendente-00001')
    await setDoc(doc(alice(), `households/${HID}/transactions/t1`), tx())
    // o membro comum não exclui a casa
    await assertFails(deleteDoc(doc(bob(), `households/${HID}`)))
    await assertSucceeds(deleteDoc(doc(alice(), `households/${HID}/transactions/t1`)))
    await assertSucceeds(deleteDoc(doc(alice(), inviteDoc(HID, 'convite-pendente-00001'))))
    await assertSucceeds(deleteDoc(doc(alice(), memberDoc(HID, 'bob'))))
    await assertSucceeds(commit(alice(), closeHouseholdOps('alice', HID)))
    await assertFails(getDoc(doc(alice(), `households/${HID}`)))
    await assertFails(setDoc(doc(alice(), `households/${HID}/transactions/t2`), tx()))
  })

  it('vínculo na área pessoal só existe com a associação real, e é só do dono da área', async () => {
    await setupHouse()
    await assertFails(setDoc(doc(bob(), membershipDoc('bob', HID)), { name: 'Casa', role: 'member', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }))
    await assertFails(getDocs(collection(bob(), 'users/alice/memberships')))
    await assertSucceeds(getDocs(collection(alice(), 'users/alice/memberships')))
    await assertFails(setDoc(doc(alice(), membershipDoc('alice', HID)), { name: 'Casa', role: 'admin', updatedAt: serverTimestamp() }, { merge: true }))
  })

  it('importar muitos lançamentos de uma vez numa casa respeita o limite de leituras das regras', async () => {
    await setupHouse()
    const ops: WriteOp[] = Array.from({ length: 120 }, (_, i) => ({ path: `households/${HID}/transactions/imp-${i}`, data: { ...tx(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() } }))
    await assertSucceeds(commit(alice(), ops))
  })
})
