import { setUidGetter } from '@/lib/authToken'
import { readSaved, SAVED_MAX_AGE, SAVED_MAX_ENTRIES, savedQuery, writeSaved } from './saved'

const KEY = ['quote', 'b3', 'PETR4'] as const
const mine = (uid = 'u1') => Object.keys(localStorage).filter((k) => k.startsWith('prumo:mercado:') && k.endsWith(`:${uid}`))

beforeEach(() => {
  localStorage.clear()
  setUidGetter(() => 'u1')
})
afterEach(() => setUidGetter(null))

describe('dados de mercado salvos no aparelho', () => {
  it('guarda e lê o último resultado, com a hora, separado por usuário', () => {
    writeSaved(KEY, { price: 40.6 }, 1000)
    expect(readSaved(KEY, 2000)).toEqual({ at: 1000, data: { price: 40.6 } })
    setUidGetter(() => 'u2')
    expect(readSaved(KEY, 2000)).toBeUndefined()
  })

  it('a chave começa com prumo: e termina no uid (a exclusão da conta apaga)', () => {
    writeSaved(KEY, { price: 1 })
    expect(mine()).toEqual(['prumo:mercado:["quote","b3","PETR4"]:u1'])
  })

  it('sem sessão não guarda nem lê nada', () => {
    setUidGetter(null)
    writeSaved(KEY, { price: 1 })
    expect(localStorage.length).toBe(0)
    expect(readSaved(KEY)).toBeUndefined()
  })

  it('o que passou de 7 dias é descartado ao ler', () => {
    writeSaved(KEY, { price: 1 }, 0)
    expect(readSaved(KEY, SAVED_MAX_AGE)).toBeDefined()
    expect(readSaved(KEY, SAVED_MAX_AGE + 1)).toBeUndefined()
    expect(mine()).toEqual([])
  })

  it('um prazo maior vale para quem pede (indicadores do Banco Central)', () => {
    const DAY = 24 * 3600_000
    writeSaved(['bcb', 'selic'], { value: 15, date: '01/12/2026' }, 0)
    expect(readSaved(['bcb', 'selic'], 20 * DAY, 31 * DAY)?.data).toEqual({ value: 15, date: '01/12/2026' })
    vi.useFakeTimers({ toFake: ['Date'], now: 20 * DAY })
    expect(savedQuery(['bcb', 'selic'], async () => ({}), { maxAge: 31 * DAY }).initialDataUpdatedAt()).toBe(0)
    vi.useRealTimers()
    expect(readSaved(['bcb', 'selic'], 32 * DAY, 31 * DAY)).toBeUndefined()
  })

  it('conteúdo estragado é ignorado e apagado', () => {
    localStorage.setItem('prumo:mercado:["quote","b3","PETR4"]:u1', '{quebrado')
    expect(readSaved(KEY)).toBeUndefined()
    localStorage.setItem('prumo:mercado:["quote","b3","PETR4"]:u1', JSON.stringify({ at: 1 }))
    expect(readSaved(KEY, 2)).toBeUndefined()
    expect(mine()).toEqual([])
  })

  it(`guarda no máximo ${SAVED_MAX_ENTRIES} consultas por usuário: saem as mais antigas`, () => {
    for (let i = 0; i <= SAVED_MAX_ENTRIES; i++) writeSaved(['quote', 'b3', `T${i}`], { i }, i)
    writeSaved(KEY, { price: 1 }, 5)
    setUidGetter(() => 'u2')
    writeSaved(KEY, { price: 2 }, 0)
    setUidGetter(() => 'u1')
    expect(mine()).toHaveLength(SAVED_MAX_ENTRIES)
    expect(readSaved(['quote', 'b3', 'T0'], 10)).toBeUndefined()
    expect(readSaved(['quote', 'b3', 'T1'], 10)).toBeUndefined()
    expect(readSaved(['quote', 'b3', `T${SAVED_MAX_ENTRIES}`], 10)).toBeDefined()
    expect(mine('u2')).toHaveLength(1)
  })

  it('armazenamento cheio: abre espaço e tenta de novo uma vez', () => {
    for (let i = 0; i < 10; i++) writeSaved(['quote', 'b3', `T${i}`], { i }, i)
    const setItem = Storage.prototype.setItem
    let fails = 1
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (fails-- > 0) throw new DOMException('cheio', 'QuotaExceededError')
      setItem.call(this, k, v)
    })
    writeSaved(KEY, { price: 3 }, 100)
    spy.mockRestore()
    expect(readSaved(KEY, 100)?.data).toEqual({ price: 3 })
  })

  it('savedQuery: começa pelo dado salvo (com a hora dele) e grava cada resultado novo', async () => {
    const savedAt = Date.now() - 60_000
    writeSaved(KEY, { price: 40.6 }, savedAt)
    const options = savedQuery(KEY, async () => ({ price: 41 }))
    expect(options.queryKey).toBe(KEY)
    expect(options.initialData()).toEqual({ price: 40.6 })
    expect(options.initialDataUpdatedAt()).toBe(savedAt)
    expect(await options.queryFn()).toEqual({ price: 41 })
    expect(readSaved<{ price: number }>(KEY)?.data).toEqual({ price: 41 })
  })

  it('savedQuery: sem dado salvo, não há dado inicial (a tela mostra o carregamento)', () => {
    const options = savedQuery(KEY, async () => ({ price: 41 }))
    expect(options.initialData()).toBeUndefined()
    expect(options.initialDataUpdatedAt()).toBeUndefined()
  })

  it('savedQuery: uma falha não apaga o dado salvo', async () => {
    writeSaved(KEY, { price: 40.6 }, 1000)
    await expect(savedQuery(KEY, async () => { throw new Error('fora do ar') }).queryFn()).rejects.toThrow('fora do ar')
    expect(readSaved(KEY, 2000)?.data).toEqual({ price: 40.6 })
  })
})
