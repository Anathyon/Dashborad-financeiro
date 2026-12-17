/** Minúsculas e sem acentos: "Alimentação" e "alimentacao" se encontram numa busca. */
export const normalizeText = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
