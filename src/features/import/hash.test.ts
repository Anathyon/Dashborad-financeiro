import { describe, expect, it } from 'vitest'
import { fnv1a64 } from './hash'

describe('fnv1a64', () => {
  it('bate com os vetores de teste do FNV-1a de 64 bits', () => {
    expect(fnv1a64('')).toBe('cbf29ce484222325')
    expect(fnv1a64('a')).toBe('af63dc4c8601ec8c')
    expect(fnv1a64('foobar')).toBe('85944171f73967e8')
  })

  it('usa os bytes UTF-8 (acentos contam) e sempre devolve 16 caracteres', () => {
    expect(fnv1a64('São')).not.toBe(fnv1a64('Sao'))
    for (const s of ['x', 'conta|2026-12-01|-2390|padaria|0', '🙂']) expect(fnv1a64(s)).toMatch(/^[0-9a-f]{16}$/)
  })
})
