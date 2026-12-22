import { Accessibility, CandlestickChart, FileUp, Minus, Moon, Plus, Search, Sun, Volume2, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useBackdropClose } from '@/components/ui/useBackdropClose'
import { useNavigate } from 'react-router-dom'
import { NAV_GROUPS } from '@/components/layout/nav'
import { openA11yPanel } from '@/features/a11y/panel'
import { readCurrentPage, speechSupported } from '@/features/a11y/speech'
import { assetPath } from '@/features/market/format'
import { useAssetSearch } from '@/features/market/useMarket'
import { cn } from '@/lib/cn'
import { useTheme } from '@/lib/theme'
import { looksLikeB3Ticker, matchCommands, orderByGroup, type CommandItem } from './commands'
import { isApple, isPaletteShortcut, openQuickAdd, PALETTE_EVENT } from './events'

interface Command extends CommandItem {
  icon: LucideIcon
  /** texto de apoio à direita (nome da empresa, grupo do menu) */
  hint?: string
  run: () => void
}

/**
 * Busca rápida (Ctrl + K): leva a qualquer página, faz as ações mais comuns e abre ativos da B3 pelo código ou pelo
 * nome. Segue o padrão de combobox do ARIA: o foco fica no campo e as setas movem a opção ativa.
 */
export function CommandPalette() {
  const dialog = useRef<HTMLDialogElement>(null)
  const backdropClose = useBackdropClose()
  /** número da abertura (0 = fechada): cada abertura começa com o campo vazio */
  const [session, setSession] = useState(0)
  useEffect(() => {
    const show = () => {
      if (dialog.current?.open) return
      setSession((n) => n + 1)
      dialog.current?.showModal()
    }
    const onKey = (e: KeyboardEvent) => {
      if (!isPaletteShortcut(e)) return
      e.preventDefault()
      if (dialog.current?.open) dialog.current.close()
      else show()
    }
    window.addEventListener(PALETTE_EVENT, show)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener(PALETTE_EVENT, show)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-label="Busca rápida"
      onClose={() => setSession(0)}
      {...backdropClose} // clique no fundo escurecido (não um arrasto que termina nele)
      className="mx-auto mb-auto mt-[10vh] w-[38rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl bg-surface p-0 text-slate-900 shadow-2xl ring-1 ring-slate-200 backdrop:bg-slate-950/50 open:motion-safe:animate-fade-up"
    >
      {session > 0 && <Palette key={session} onClose={() => dialog.current?.close()} />}
    </dialog>
  )
}

function Palette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const { theme, setPreference } = useTheme()
  const [query, setQuery] = useState('')
  /** opção ativa; volta para a primeira quando o texto muda */
  const [active, setActive] = useState({ query: '', index: 0 })
  const search = useAssetSearch(query)
  const listId = useId()
  const optionId = useId()

  const go = (to: string) => () => navigate(to)
  const base: Command[] = [
    ...NAV_GROUPS.flatMap((g) => g.items.map((item): Command => ({
      id: `pagina:${item.to}`, group: 'Páginas', label: item.label, keywords: g.label, hint: g.label, icon: item.icon, run: go(item.to),
    }))),
    { id: 'pagina:/importar', group: 'Páginas', label: 'Importar extrato', keywords: 'ofx csv banco arquivo', hint: 'Dia a dia', icon: FileUp, run: go('/importar') },
    { id: 'acao:despesa', group: 'Ações', label: 'Nova despesa', keywords: 'lançamento gasto transação pagar', icon: Minus, run: () => openQuickAdd('expense') },
    { id: 'acao:receita', group: 'Ações', label: 'Nova receita', keywords: 'lançamento salário transação entrada', icon: Plus, run: () => openQuickAdd('income') },
    {
      id: 'acao:tema', group: 'Ações', label: theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro', keywords: 'aparência modo noturno cores',
      icon: theme === 'dark' ? Sun : Moon, run: () => setPreference(theme === 'dark' ? 'light' : 'dark'),
    },
    { id: 'acao:acessibilidade', group: 'Ações', label: 'Abrir acessibilidade', keywords: 'fonte letra tamanho contraste libras atalhos teclado', icon: Accessibility, run: openA11yPanel },
    ...(speechSupported()
      ? [{ id: 'acao:ler', group: 'Ações', label: 'Ler a página em voz alta', keywords: 'acessibilidade áudio fala ouvir', icon: Volume2, run: readCurrentPage } satisfies Command]
      : []),
  ]

  const ticker = query.trim().toUpperCase()
  const assets: Command[] = []
  if (looksLikeB3Ticker(ticker)) assets.push({ id: `ativo:${ticker}`, group: 'Ativos', label: `Abrir ${ticker}`, icon: CandlestickChart, run: go(assetPath(ticker)) })
  for (const item of (search.searchable ? search.data ?? [] : []).slice(0, 6)) {
    if (item.symbol.toUpperCase() === ticker) continue
    assets.push({ id: `ativo:${item.symbol}`, group: 'Ativos', label: item.symbol, hint: item.name && item.name !== item.symbol ? item.name : undefined, icon: CandlestickChart, run: go(assetPath(item.symbol)) })
  }
  const results = orderByGroup([...matchCommands(base, query), ...assets])
  const index = active.query === query ? Math.min(active.index, Math.max(results.length - 1, 0)) : 0
  const current = results[index]
  const searching = search.searchable && (search.typing || search.isFetching)

  const execute = (command: Command) => {
    onClose() // fecha antes: a ação pode abrir outra janela (lançamento rápido, acessibilidade) ou ler a página
    command.run()
  }
  const move = (delta: number) => {
    if (results.length === 0) return
    setActive({ query, index: (index + delta + results.length) % results.length })
  }

  // a opção ativa sempre visível na lista
  const activeDomId = current ? `${optionId}-${index}` : undefined
  useEffect(() => {
    if (activeDomId) document.getElementById(activeDomId)?.scrollIntoView({ block: 'nearest' })
  }, [activeDomId])

  const apple = isApple()
  const positions = new Map(results.map((r, i) => [r.id, i]))
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { input.current?.focus() }, []) // a janela abriu para digitar
  return (
    <div>
      <div className="flex items-center gap-3 border-b border-slate-200 px-4">
        <Search size={18} aria-hidden className="flex-none text-slate-500" />
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeDomId}
          aria-autocomplete="list"
          aria-label="Buscar páginas, ações e ativos"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
            else if (e.key === 'Enter') { e.preventDefault(); if (current) execute(current) }
          }}
          placeholder="Buscar páginas, ações e ativos (ex.: PETR4)"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent py-4 text-base outline-none placeholder:text-slate-500"
        />
        <kbd className="hidden flex-none rounded border border-slate-300 px-1.5 py-0.5 text-[11px] text-slate-500 sm:block">Esc</kbd>
      </div>

      <div id={listId} role="listbox" aria-label="Resultados" className="max-h-[min(60vh,26rem)] overflow-y-auto p-2">
        {(['Páginas', 'Ações', 'Ativos'] as const).map((group) => {
          const items = results.filter((r) => r.group === group)
          const showStatus = group === 'Ativos' && items.length === 0 && searching
          if (items.length === 0 && !showStatus) return null
          return (
            <div key={group} role="group" aria-labelledby={`${listId}-${group}`} className="py-1">
              <p id={`${listId}-${group}`} role="presentation" className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{group}</p>
              {showStatus && <p className="px-3 py-2 text-sm text-slate-500">Buscando ativos…</p>}
              {items.map((command) => {
                const i = positions.get(command.id) ?? 0
                const Icon = command.icon
                return (
                    <div
                      key={command.id}
                      id={`${optionId}-${i}`}
                      role="option"
                      aria-selected={i === index}
                      onMouseMove={() => { if (i !== index) setActive({ query, index: i }) }}
                      onClick={() => execute(command)}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm',
                        i === index ? 'bg-brand-50 text-brand-800' : 'text-slate-700',
                      )}
                    >
                      <Icon size={18} aria-hidden className={cn('flex-none', i === index ? 'text-brand-700' : 'text-slate-500')} />
                      <span className="font-medium">{command.label}</span>
                      {command.hint && <span className="ml-auto truncate pl-3 text-xs text-slate-500">{command.hint}</span>}
                    </div>
                )
              })}
            </div>
          )
        })}
      </div>
      {results.length === 0 && !searching && (
        <p className="px-5 pb-6 text-center text-sm text-slate-500">
          Nada encontrado para “{query.trim()}”. Tente o nome de uma página ou o código de um ativo, como PETR4.
        </p>
      )}
      <p role="status" className="sr-only">{results.length === 0 ? 'Nenhum resultado' : `${results.length} resultado${results.length > 1 ? 's' : ''}`}</p>

      <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200 px-4 py-2.5 text-xs text-slate-500 sm:flex">
        <span><Kbd>↑</Kbd> <Kbd>↓</Kbd> navegar</span>
        <span><Kbd>Enter</Kbd> abrir</span>
        <span><Kbd>Esc</Kbd> fechar</span>
        <span className="ml-auto"><Kbd>{apple ? '⌥ ⇧ N' : 'Alt Shift N'}</Kbd> novo lançamento</span>
      </div>
    </div>
  )
}

function Kbd({ children }: { children: string }) {
  return <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-sans text-[11px] text-slate-600">{children}</kbd>
}
