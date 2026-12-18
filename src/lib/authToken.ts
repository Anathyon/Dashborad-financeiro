/** Ponte entre o AuthProvider e a camada de API (evita importar o Firebase nos módulos de API). */
type Getter = () => Promise<string | null>
let getter: Getter | null = null
export const setIdTokenGetter = (fn: Getter | null) => { getter = fn }
export const getIdToken = async () => (getter ? getter() : null)

/** Usuário da sessão: separa por pessoa o que a camada de API guarda no aparelho. */
let uidGetter: (() => string | null) | null = null
export const setUidGetter = (fn: (() => string | null) | null) => { uidGetter = fn }
export const getSessionUid = () => (uidGetter ? uidGetter() : null)
