import type { FirebaseApp } from 'firebase/app'
import { getAppCheckToken, initAppCheck, resetAppCheckForTests } from './appCheck'

const app = { name: '[DEFAULT]' } as FirebaseApp

function fakeModule(token: () => Promise<{ token: string }> = async () => ({ token: 'AC_TOKEN' })) {
  const initializeAppCheck = vi.fn(() => ({ app }))
  class ReCaptchaEnterpriseProvider { key: string; constructor(key: string) { this.key = key } }
  class ReCaptchaV3Provider { key: string; constructor(key: string) { this.key = key } }
  const mod = { initializeAppCheck, ReCaptchaEnterpriseProvider, ReCaptchaV3Provider, getToken: vi.fn(token) }
  return { mod, load: vi.fn(async () => mod as never) }
}

afterEach(() => {
  resetAppCheckForTests()
  delete (globalThis as { FIREBASE_APPCHECK_DEBUG_TOKEN?: unknown }).FIREBASE_APPCHECK_DEBUG_TOKEN
})

describe('App Check', () => {
  it('sem a chave do site não faz nada nem baixa o SDK', async () => {
    const { load } = fakeModule()
    expect(await initAppCheck(app, {}, load)).toBe(false)
    expect(await initAppCheck(app, { VITE_APPCHECK_SITE_KEY: '   ' }, load)).toBe(false)
    expect(load).not.toHaveBeenCalled()
    expect(await getAppCheckToken()).toBeNull()
  })

  it('fica desligado nos emuladores', async () => {
    const { load } = fakeModule()
    expect(await initAppCheck(app, { VITE_APPCHECK_SITE_KEY: 'k', VITE_USE_EMULATORS: 'true' }, load)).toBe(false)
    expect(load).not.toHaveBeenCalled()
  })

  it('usa o reCAPTCHA Enterprise por padrão, com renovação automática, e entrega o token', async () => {
    const { mod, load } = fakeModule()
    expect(await initAppCheck(app, { VITE_APPCHECK_SITE_KEY: 'site-key' }, load)).toBe(true)
    const [calledApp, options] = mod.initializeAppCheck.mock.calls[0] as unknown as [FirebaseApp, { provider: object; isTokenAutoRefreshEnabled: boolean }]
    expect(calledApp).toBe(app)
    expect(options.provider).toBeInstanceOf(mod.ReCaptchaEnterpriseProvider)
    expect(options.provider).toMatchObject({ key: 'site-key' })
    expect(options.isTokenAutoRefreshEnabled).toBe(true)
    expect(await getAppCheckToken()).toBe('AC_TOKEN')
    // inicializar de novo não cria outra instância (o SDK lançaria erro)
    expect(await initAppCheck(app, { VITE_APPCHECK_SITE_KEY: 'site-key' }, load)).toBe(true)
    expect(mod.initializeAppCheck).toHaveBeenCalledTimes(1)
  })

  it('aceita o reCAPTCHA v3', async () => {
    const { mod, load } = fakeModule()
    await initAppCheck(app, { VITE_APPCHECK_SITE_KEY: 'k', VITE_APPCHECK_PROVIDER: 'v3' }, load)
    const [, options] = mod.initializeAppCheck.mock.calls[0] as unknown as [FirebaseApp, { provider: object }]
    expect(options.provider).toBeInstanceOf(mod.ReCaptchaV3Provider)
  })

  it('token de depuração só em desenvolvimento', async () => {
    const g = globalThis as { FIREBASE_APPCHECK_DEBUG_TOKEN?: unknown }
    await initAppCheck(app, { VITE_APPCHECK_SITE_KEY: 'k', VITE_APPCHECK_DEBUG_TOKEN: 'abc', DEV: false }, fakeModule().load)
    expect(g.FIREBASE_APPCHECK_DEBUG_TOKEN).toBeUndefined()
    resetAppCheckForTests()
    await initAppCheck(app, { VITE_APPCHECK_SITE_KEY: 'k', VITE_APPCHECK_DEBUG_TOKEN: 'abc', DEV: true }, fakeModule().load)
    expect(g.FIREBASE_APPCHECK_DEBUG_TOKEN).toBe('abc')
    resetAppCheckForTests()
    await initAppCheck(app, { VITE_APPCHECK_SITE_KEY: 'k', VITE_APPCHECK_DEBUG_TOKEN: 'true', DEV: true }, fakeModule().load)
    expect(g.FIREBASE_APPCHECK_DEBUG_TOKEN).toBe(true)
  })

  it('falha ao obter o token vira null (o proxy decide se aceita)', async () => {
    const { load } = fakeModule(async () => { throw new Error('recaptcha bloqueado') })
    await initAppCheck(app, { VITE_APPCHECK_SITE_KEY: 'k' }, load)
    expect(await getAppCheckToken()).toBeNull()
  })
})
