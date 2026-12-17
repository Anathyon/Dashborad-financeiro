import type { FirebaseApp } from 'firebase/app'
import type { AppCheck } from 'firebase/app-check'

/**
 * Firebase App Check (opcional): mostra ao Firestore, ao Auth e ao proxy de cotações que a requisição vem do FinDash
 * aberto num navegador de verdade (via reCAPTCHA), e não de um script que copiou a configuração pública do projeto.
 *
 * Liga com VITE_APPCHECK_SITE_KEY (chave do reCAPTCHA Enterprise; com VITE_APPCHECK_PROVIDER=v3, do reCAPTCHA v3).
 * Sem a chave não faz nada, nem baixa o código do App Check. Nos emuladores fica sempre desligado.
 * Em desenvolvimento, VITE_APPCHECK_DEBUG_TOKEN usa um token de depuração cadastrado no console do Firebase.
 */
export interface AppCheckEnv {
  VITE_APPCHECK_SITE_KEY?: string
  VITE_APPCHECK_PROVIDER?: string
  VITE_APPCHECK_DEBUG_TOKEN?: string
  VITE_USE_EMULATORS?: string
  DEV?: boolean
}

type AppCheckModule = typeof import('firebase/app-check')

let active: { appCheck: AppCheck; getToken: AppCheckModule['getToken'] } | null = null

/** Precisa rodar antes do primeiro acesso ao Firestore: as requisições anteriores sairiam sem o token. */
export async function initAppCheck(
  app: FirebaseApp,
  env: AppCheckEnv = import.meta.env,
  load: () => Promise<AppCheckModule> = () => import('firebase/app-check'),
): Promise<boolean> {
  if (active) return true
  const siteKey = env.VITE_APPCHECK_SITE_KEY?.trim()
  if (!siteKey || env.VITE_USE_EMULATORS === 'true') return false
  const mod = await load()
  if (env.DEV && env.VITE_APPCHECK_DEBUG_TOKEN) {
    // "true" pede ao SDK para gerar um token e mostrá-lo no console, para cadastrar no Firebase
    ;(globalThis as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN =
      env.VITE_APPCHECK_DEBUG_TOKEN === 'true' ? true : env.VITE_APPCHECK_DEBUG_TOKEN
  }
  const provider = env.VITE_APPCHECK_PROVIDER === 'v3' ? new mod.ReCaptchaV3Provider(siteKey) : new mod.ReCaptchaEnterpriseProvider(siteKey)
  active = { appCheck: mod.initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true }), getToken: mod.getToken }
  return true
}

/** Token atual para o cabeçalho X-Firebase-AppCheck do proxy; null quando o App Check está desligado ou falhou. */
export async function getAppCheckToken(): Promise<string | null> {
  if (!active) return null
  try {
    return (await active.getToken(active.appCheck)).token
  } catch {
    // o proxy decide: se exigir App Check, responde 401 e a tela mostra o erro de cotação
    return null
  }
}

export function resetAppCheckForTests() {
  active = null
}
