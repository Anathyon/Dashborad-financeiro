import { missingFirebaseEnv, REQUIRED_FIREBASE_ENV } from './env'

const full = Object.fromEntries(REQUIRED_FIREBASE_ENV.map((k) => [k, 'x']))

describe('missingFirebaseEnv', () => {
  it('não reporta nada quando tudo está configurado', () => {
    expect(missingFirebaseEnv(full)).toEqual([])
  })
  it('detecta variáveis ausentes, vazias ou só com espaços', () => {
    const env = { ...full, VITE_FIREBASE_API_KEY: '', VITE_FIREBASE_APP_ID: '   ' } as Record<string, unknown>
    delete env.VITE_FIREBASE_PROJECT_ID
    expect(missingFirebaseEnv(env)).toEqual(['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID'])
  })
})
