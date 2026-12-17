import { authSchema, PASSWORD_RULE, TERMS_RULE } from './schema'

const messages = (mode: 'login' | 'signup', v: Record<string, unknown>) => {
  const r = authSchema(mode).safeParse({ email: 'a@b.com', password: 'Senha1234', terms: mode === 'signup' ? true : undefined, ...v })
  return r.success ? [] : r.error.issues.map((i) => `${String(i.path[0])}: ${i.message}`)
}

describe('authSchema', () => {
  it('cadastro exige senha com 8+ caracteres, letras e números', () => {
    expect(messages('signup', {})).toEqual([])
    for (const weak of ['abcdefgh', '12345678', 'Ab1', '']) {
      expect(messages('signup', { password: weak }).every((m) => m === `password: ${PASSWORD_RULE}`)).toBe(true)
      expect(messages('signup', { password: weak }).length).toBeGreaterThan(0)
    }
  })
  it('login aceita qualquer senha não vazia (contas antigas podem ter regra diferente)', () => {
    expect(messages('login', { password: 'abc' })).toEqual([])
    expect(messages('login', { password: '' })).toEqual(['password: Informe a senha'])
  })
  it('e-mail inválido é recusado nos dois modos', () => {
    for (const mode of ['login', 'signup'] as const) expect(messages(mode, { email: 'invalido' })).toEqual(['email: E-mail inválido'])
  })
  it('nome é opcional, mas limitado', () => {
    expect(messages('signup', { name: undefined })).toEqual([])
    expect(messages('signup', { name: 'x'.repeat(61) })).toEqual(['name: Use no máximo 60 caracteres'])
  })
  it('cadastro exige o aceite dos termos; o login não', () => {
    expect(messages('signup', { terms: false })).toEqual([`terms: ${TERMS_RULE}`])
    expect(messages('signup', { terms: undefined })).toEqual([`terms: ${TERMS_RULE}`])
    expect(messages('login', { terms: undefined })).toEqual([])
  })
})
