import type { TransactionType } from '@/db'

/**
 * Atalhos globais: a busca rápida (paleta de comandos) e o lançamento rápido abrem de qualquer tela, pelo teclado
 * ou por botões. Os componentes ficam montados no layout e escutam estes eventos.
 */
export const QUICK_ADD_EVENT = 'findash:quick-add'
export const PALETTE_EVENT = 'findash:palette'

export const openQuickAdd = (type: TransactionType = 'expense') =>
  window.dispatchEvent(new CustomEvent<TransactionType>(QUICK_ADD_EVENT, { detail: type }))
export const openPalette = () => window.dispatchEvent(new Event(PALETTE_EVENT))

type Keys = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>

/** Ctrl + K (⌘ + K no Mac): o atalho de busca que a maioria dos aplicativos usa. */
export const isPaletteShortcut = (e: Keys) => (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k'
/** Alt + Shift + N: com dois modificadores, não briga com leitores de tela nem com a digitação. */
export const isQuickAddShortcut = (e: Keys) => e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyN'

export const isApple = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.userAgent)

/** Atalhos do teclado, para a ajuda (painel de acessibilidade e rodapé da busca). */
export const SHORTCUTS = [
  { keys: ['Ctrl', 'K'], apple: ['⌘', 'K'], label: 'Buscar páginas, ações e ativos' },
  { keys: ['Alt', 'Shift', 'N'], apple: ['⌥', '⇧', 'N'], label: 'Novo lançamento' },
  { keys: ['Alt', 'Shift', 'A'], apple: ['⌥', '⇧', 'A'], label: 'Abrir o painel de acessibilidade' },
] as const
