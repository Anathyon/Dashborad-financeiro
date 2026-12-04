export const REQUIRED_FIREBASE_ENV = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const

/** Nomes das variáveis obrigatórias que estão ausentes ou vazias (nunca os valores). */
export function missingFirebaseEnv(env: Record<string, unknown> = import.meta.env): string[] {
  return REQUIRED_FIREBASE_ENV.filter((key) => String(env[key] ?? '').trim() === '')
}
