import { Timestamp } from 'firebase/firestore'
import { normalizeDoc, prepareUpdate, sortItems, stripUndefined, toPlainJson } from './docs'

describe('normalizeDoc', () => {
  it('põe o id e converte Timestamps em milissegundos', () => {
    const doc = normalizeDoc<{ id: string; a: number; createdAt: number; tags: string[] }>('x1', {
      a: 1, createdAt: Timestamp.fromMillis(1_700_000_000_123), tags: ['a'],
    })
    expect(doc).toEqual({ id: 'x1', a: 1, createdAt: 1_700_000_000_123, tags: ['a'] })
  })
})

describe('toPlainJson', () => {
  it('converte datas do Firestore em ISO em qualquer profundidade e mantém o resto', () => {
    const at = Timestamp.fromDate(new Date('2026-12-16T10:00:00Z'))
    expect(toPlainJson({ a: 1, createdAt: at, tags: ['x'], parcela: { em: at, n: 2 }, nada: null })).toEqual({
      a: 1, createdAt: '2026-12-16T10:00:00.000Z', tags: ['x'], parcela: { em: '2026-12-16T10:00:00.000Z', n: 2 }, nada: null,
    })
    expect(toPlainJson([at, 'y'])).toEqual(['2026-12-16T10:00:00.000Z', 'y'])
  })
})

describe('stripUndefined / prepareUpdate', () => {
  it('remove campos undefined ao criar', () => {
    expect(stripUndefined({ a: 1, b: undefined, c: null })).toEqual({ a: 1, c: null })
  })
  it('em atualização, undefined vira "apagar o campo"', () => {
    const out = prepareUpdate({ a: 1, b: undefined })
    expect(out.a).toBe(1)
    expect(out.b).toBeDefined() // o marcador deleteField() do Firestore
    expect(out.b).not.toBeUndefined()
  })
})

describe('sortItems', () => {
  const t = (id: string, date: string, createdAt?: number) => ({ id, date, createdAt })

  it('ordena pelo campo (mais recente primeiro) e desempata pelo mais recém-criado', () => {
    const sorted = sortItems([t('a', '2026-12-01', 1), t('b', '2026-12-03', 1), t('c', '2026-12-03', 5), t('d', '2026-12-02')], 'date')
    expect(sorted.map((x) => x.id)).toEqual(['c', 'b', 'd', 'a'])
  })
  it('sem createdAt cai no id (estável)', () => {
    const sorted = sortItems([t('a', '2026-12-03'), t('b', '2026-12-03')], 'date')
    expect(sorted.map((x) => x.id)).toEqual(['b', 'a'])
  })
  it('sem campo de ordenação mantém a ordem de criação', () => {
    const sorted = sortItems([t('b', 'x', 20), t('a', 'x', 10), t('c', 'x')])
    expect(sorted.map((x) => x.id)).toEqual(['c', 'a', 'b'])
  })
  it('não altera a lista original', () => {
    const list = [t('a', '2026-01-01'), t('b', '2026-02-01')]
    sortItems(list, 'date')
    expect(list.map((x) => x.id)).toEqual(['a', 'b'])
  })
})
