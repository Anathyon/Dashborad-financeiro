/** Etiquetas livres dos lançamentos. Os limites espelham `validTransaction` em firestore.rules. */
export const MAX_TAGS = 10
export const MAX_TAG = 24

/** "#Mercado Livre" → "mercado-livre": minúsculas, sem "#", espaço vira hífen e só ficam letras, números, "-" e "_". */
export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_TAG)
}

/** Separa um texto em tags (espaço, vírgula, ponto e vírgula ou quebra de linha), sem repetir nem deixar vazias. */
export function parseTags(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map(normalizeTag).filter(Boolean))]
}

/** Junta as tags do texto às já existentes, respeitando o limite e ignorando repetidas. */
export function addTags(current: readonly string[], text: string): string[] {
  const out = [...current]
  for (const tag of parseTags(text)) if (out.length < MAX_TAGS && !out.includes(tag)) out.push(tag)
  return out
}

/** Todas as tags em uso, da mais usada para a menos usada (empate: ordem alfabética). */
export function tagCounts(items: readonly { tags?: readonly string[] }[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const item of items) for (const tag of item.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'pt-BR'))
}
