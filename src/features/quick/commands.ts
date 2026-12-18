import { normalizeText } from '@/lib/text'

export type CommandGroup = 'Páginas' | 'Ações' | 'Ativos'
export const COMMAND_GROUPS: readonly CommandGroup[] = ['Páginas', 'Ações', 'Ativos']

export interface CommandItem {
  id: string
  group: CommandGroup
  label: string
  /** outras palavras que levam ao comando (sinônimos, o grupo do menu...) */
  keywords?: string
}

/**
 * Filtra pelo texto digitado, sem diferenciar maiúsculas nem acentos: cada palavra precisa aparecer no nome ou nas
 * palavras-chave. Quem começa com o que foi digitado vem antes; fora isso, a ordem original fica.
 */
export function matchCommands<T extends CommandItem>(items: readonly T[], query: string): T[] {
  const q = normalizeText(query)
  const tokens = q.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return [...items]
  const hits = items.filter((item) => {
    const hay = normalizeText(`${item.label} ${item.keywords ?? ''}`)
    return tokens.every((t) => hay.includes(t))
  })
  const starts = (item: T) => (normalizeText(item.label).startsWith(q) ? 0 : 1)
  return hits.map((item, i) => ({ item, i })).sort((a, b) => starts(a.item) - starts(b.item) || a.i - b.i).map((x) => x.item)
}

/** Na ordem dos grupos (a lista na tela e as setas do teclado seguem a mesma ordem). */
export const orderByGroup = <T extends CommandItem>(items: readonly T[]): T[] =>
  COMMAND_GROUPS.flatMap((g) => items.filter((i) => i.group === g))

/** Código de negociação da B3 completo: raiz de 4 caracteres e o número, ex.: PETR4, HGLG11, B3SA3, AAPL34, PETR4F. */
export const looksLikeB3Ticker = (text: string) => /^[A-Z][A-Z0-9]{3}\d{1,2}F?$/.test(text.trim().toUpperCase())
