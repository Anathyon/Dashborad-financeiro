import { addTags, MAX_TAG, MAX_TAGS, normalizeTag, parseTags, tagCounts } from './tags'

describe('normalizeTag', () => {
  it('minúsculas, sem # e com hífen no lugar de espaços', () => {
    expect(normalizeTag('#Viagem')).toBe('viagem')
    expect(normalizeTag('  Mercado Livre  ')).toBe('mercado-livre')
    expect(normalizeTag('##Reembolsável')).toBe('reembolsável')
  })
  it('remove símbolos e hífens soltos, mas mantém acentos, números e sublinhado', () => {
    expect(normalizeTag('café!?')).toBe('café')
    expect(normalizeTag('--a---b--')).toBe('a-b')
    expect(normalizeTag('ano_2026')).toBe('ano_2026')
    expect(normalizeTag('***')).toBe('')
  })
  it('corta no limite aceito pelas regras', () => {
    expect(normalizeTag('x'.repeat(MAX_TAG + 10))).toHaveLength(MAX_TAG)
  })
})

describe('parseTags / addTags', () => {
  it('separa por vírgula, ponto e vírgula, espaço e quebra de linha, sem repetir', () => {
    expect(parseTags('viagem, casa;  Casa\nlazer #viagem')).toEqual(['viagem', 'casa', 'lazer'])
    expect(parseTags('  , ; ')).toEqual([])
  })
  it('respeita o limite de tags e não duplica as existentes', () => {
    expect(addTags(['a'], 'a b')).toEqual(['a', 'b'])
    const many = Array.from({ length: MAX_TAGS }, (_, i) => `t${i}`)
    expect(addTags(many, 'nova')).toEqual(many)
    expect(addTags(many.slice(0, MAX_TAGS - 1), 'x y z')).toEqual([...many.slice(0, MAX_TAGS - 1), 'x'])
  })
})

describe('tagCounts', () => {
  it('conta o uso e ordena da mais usada para a menos usada (empate em ordem alfabética)', () => {
    expect(tagCounts([{ tags: ['casa', 'viagem'] }, { tags: ['viagem'] }, {}, { tags: ['ágil'] }])).toEqual([
      { tag: 'viagem', count: 2 }, { tag: 'ágil', count: 1 }, { tag: 'casa', count: 1 },
    ])
  })
})
