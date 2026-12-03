/** Ponte entre o AuthProvider e a camada de API (evita importar o Firebase nos módulos de API). */
type Getter = () => Promise<string | null>
let getter: Getter | null = null
export const setIdTokenGetter = (fn: Getter | null) => { getter = fn }
export const getIdToken = async () => (getter ? getter() : null)
