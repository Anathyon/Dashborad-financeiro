/**
 * O app se chamava FinDash e guardava as preferências com o prefixo "findash:". Esta função leva cada chave para
 * "prumo:" (se a nova ainda não existe; se existe, ela vale) e apaga a antiga. É idempotente e roda antes de o app
 * ler qualquer preferência. public/theme-init.js faz o mesmo antes do primeiro desenho; esta cópia cobre a primeira
 * abertura após a troca, quando o service worker antigo ainda pode entregar o theme-init.js anterior.
 */
export const LEGACY_PREFIX = 'findash:'
export const STORAGE_PREFIX = 'prumo:'

export function migrateLegacyStorage(storage: Storage = localStorage): void {
  try {
    const legacy: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key?.startsWith(LEGACY_PREFIX)) legacy.push(key)
    }
    for (const key of legacy) {
      const value = storage.getItem(key)
      const renamed = STORAGE_PREFIX + key.slice(LEGACY_PREFIX.length)
      storage.removeItem(key) // antes de gravar: a cópia não dobra o espaço usado
      try {
        if (value !== null && storage.getItem(renamed) === null) storage.setItem(renamed, value)
      } catch {
        // sem espaço: perde-se só essa preferência (o app volta ao padrão nela)
      }
    }
  } catch {
    // sem localStorage (modo privado restrito): nada a migrar
  }
}
