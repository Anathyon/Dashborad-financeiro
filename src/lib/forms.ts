/** Campo numérico opcional de formulário: vazio vira `undefined` (e não NaN), para o schema tratá-lo como "não informado". */
export const optionalNumber = (v: unknown): number | undefined => {
  if (v === '' || v === null || v === undefined) return undefined
  const n = Number(v)
  return Number.isNaN(n) ? undefined : n
}

/** Select/texto opcional: vazio vira `undefined`. */
export const optionalText = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined)

/**
 * Valores para `defaultValues`/`reset()` com os campos opcionais vazios ('' no lugar de `undefined`).
 *
 * O React Hook Form 7.9x ignora `undefined` no reset: o campo continua com o que foi digitado e o valor vai junto no
 * próximo envio (ex.: as parcelas de uma compra passavam para o lançamento seguinte). Use junto com
 * `shouldUnregister: true`: assim '' limpa o campo, o `setValueAs` (optionalNumber/optionalText) o devolve como
 * `undefined` e um campo escondido (desmontado) não é enviado.
 */
export function blankMissing<T extends object>(values: T): T {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === undefined ? '' : v])) as T
}
