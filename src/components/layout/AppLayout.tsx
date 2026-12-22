import { LogOut, Menu, Plus, Search, X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { NavLink, Outlet, useLocation, useNavigation } from 'react-router-dom'
import { Logo } from '@/components/ui/Logo'
import { NAV_GROUPS, type NavItem } from './nav'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { A11yButton } from '@/features/a11y/A11yPanel'
import { AlertsButton, AlertsPanel } from '@/features/alerts/AlertsCenter'
import { AlertsProvider } from '@/features/alerts/AlertsProvider'
import { useAuth } from '@/features/auth/AuthProvider'
import { EmailVerificationBanner } from '@/features/auth/EmailVerificationBanner'
import { WorkspaceBanner, WorkspaceSwitcher } from '@/features/households/WorkspaceSwitcher'
import { useRecurringGenerator } from '@/features/recurring/useRecurringGenerator'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { CommandPalette } from '@/features/quick/CommandPalette'
import { isApple, openPalette, openQuickAdd } from '@/features/quick/events'
import { QuickAddDialog } from '@/features/quick/QuickAddDialog'
import { cn } from '@/lib/cn'
import { APP_NAME } from '@/lib/useDocumentTitle'
import { useBackdropClose } from '@/components/ui/useBackdropClose'


function Brand() {
  return (
    <div className="flex items-center gap-2">
      <Logo />
      <span className="text-lg font-bold text-brand-700">{APP_NAME}</span>
    </div>
  )
}

function NavGroup({ label, items, onNavigate }: { label?: string; items: NavItem[]; onNavigate?: () => void }) {
  const id = useId() // o menu aparece duas vezes (barra lateral e gaveta do celular)
  return (
    <div role={label ? 'group' : undefined} aria-labelledby={label ? id : undefined} className="space-y-1">
      {label && <p id={id} className="px-3 pb-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>}
      {items.map(({ to, label: name, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'group/link relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100',
              isActive && 'bg-brand-50 text-brand-700',
            )
          }
        >
          {({ isActive }) => (
            <>
              {/* marcador da página atual, que desliza ao entrar */}
              {isActive && <span aria-hidden className="absolute inset-y-1.5 left-0 w-1 rounded-full bg-brand-600 motion-safe:animate-fade-in" />}
              <Icon size={18} aria-hidden className="transition-transform motion-safe:group-hover/link:scale-110" /> {name}
            </>
          )}
        </NavLink>
      ))}
    </div>
  )
}

/** Lançar e buscar: os dois atalhos mais usados, no topo do menu. */
function QuickActions({ onAction }: { onAction?: () => void }) {
  const apple = isApple()
  return (
    <div className="mb-5 space-y-2">
      <button
        type="button"
        onClick={() => { onAction?.(); openQuickAdd() }}
        aria-keyshortcuts="Alt+Shift+N"
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-primary-hover"
      >
        <Plus size={16} aria-hidden /> Novo lançamento
      </button>
      <button
        type="button"
        onClick={() => { onAction?.(); openPalette() }}
        aria-keyshortcuts="Control+K"
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-500 ring-1 ring-slate-200 transition-colors hover:bg-slate-50 hover:text-slate-700"
      >
        <Search size={16} aria-hidden /> Buscar
        <kbd aria-hidden className="ml-auto hidden rounded border border-slate-300 px-1.5 font-sans text-[11px] md:block">{apple ? '⌘ K' : 'Ctrl K'}</kbd>
      </button>
    </div>
  )
}

/** Menu + usuário: o mesmo conteúdo na barra lateral (desktop) e na gaveta (celular). */
function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const { user, displayName, logout } = useAuth()
  return (
    <>
      <WorkspaceSwitcher className="mb-4" />
      <QuickActions onAction={onNavigate} />
      <nav aria-label="Principal" className="space-y-4">
        {NAV_GROUPS.map((group) => (
          <NavGroup key={group.label ?? group.items[0]!.to} label={group.label} items={group.items} onNavigate={onNavigate} />
        ))}
      </nav>
      <div className="mt-auto border-t border-slate-200 pt-4 text-sm">
        <p className="truncate font-medium">{displayName ?? user?.email}</p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <button type="button" onClick={() => logout()} className="flex items-center gap-2 text-slate-600 hover:text-red-600">
            <LogOut size={16} aria-hidden /> Sair
          </button>
          <span className="flex items-center gap-1">
            <A11yButton />
            <ThemeToggle />
          </span>
        </div>
      </div>
    </>
  )
}

export function AppLayout() {
  const drawer = useRef<HTMLDialogElement>(null)
  const backdropClose = useBackdropClose()
  const { pathname } = useLocation()
  // a primeira visita a uma página baixa o código dela: a barra no topo mostra que o clique funcionou
  const navigating = useNavigation().state === 'loading'
  const section = pathname.split('/')[1] ?? ''
  const { personal, workspace } = useWorkspace()
  const personalId = personal.id
  useRecurringGenerator() // cria os lançamentos das recorrências que venceram, em qualquer página

  // A gaveta fecha ao navegar (inclusive pelo botão Voltar do navegador). `pathname` não é lido dentro
  // do efeito de propósito: ele só existe para disparar o fechamento.
  // oxlint-disable-next-line react/exhaustive-effect-dependencies
  useEffect(() => { drawer.current?.close() }, [pathname])
  // ...e ao crescer a tela: um <dialog> modal aberto deixaria a página inerte sem o menu visível.
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)')
    const onChange = () => { if (desktop.matches) drawer.current?.close() }
    desktop.addEventListener('change', onChange)
    return () => desktop.removeEventListener('change', onChange)
  }, [])

  // Na impressão (e no "Salvar como PDF"), as tabelas recolhidas em <details> saem abertas; depois voltam ao normal.
  useEffect(() => {
    let opened: HTMLDetailsElement[] = []
    const open = () => {
      opened = [...document.querySelectorAll<HTMLDetailsElement>('details:not([open])')]
      for (const d of opened) d.open = true
    }
    const restore = () => {
      for (const d of opened) d.open = false
      opened = []
    }
    window.addEventListener('beforeprint', open)
    window.addEventListener('afterprint', restore)
    return () => {
      window.removeEventListener('beforeprint', open)
      window.removeEventListener('afterprint', restore)
    }
  }, [])

  return (
    // key: ao trocar de usuário, os alertas dispensados e os lembretes do anterior não vazam para o novo
    <AlertsProvider key={personalId}>
      <div className="min-h-screen md:flex">
        {navigating && (
          <div aria-hidden className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-brand-100 print:hidden">
            <div className="h-full w-1/3 bg-primary motion-safe:animate-loading-bar" />
          </div>
        )}
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:shadow">
          Pular para o conteúdo
        </a>

        {/* Celular: barra superior com botão de menu (sem ela não havia nenhuma navegação abaixo de md). */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-surface px-4 py-3 md:hidden print:hidden">
          <Brand />
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Buscar" onClick={openPalette} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
              <Search size={20} aria-hidden />
            </button>
            <A11yButton />
            <AlertsButton />
            <button type="button" aria-label="Abrir menu" onClick={() => drawer.current?.showModal()} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
              <Menu size={22} aria-hidden />
            </button>
          </div>
        </header>

        <dialog
          ref={drawer}
          aria-label="Menu"
          {...backdropClose} // clique no fundo escurecido (não um arrasto que termina nele)
          className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-surface p-0 backdrop:bg-slate-950/50 md:hidden"
        >
          <div className="flex h-full flex-col p-4">
            <div className="mb-6 flex items-center justify-between">
              <Brand />
              <button type="button" aria-label="Fechar menu" onClick={() => drawer.current?.close()} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
                <X size={20} aria-hidden />
              </button>
            </div>
            <Navigation onNavigate={() => drawer.current?.close()} />
          </div>
        </dialog>

        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-surface p-4 md:flex print:hidden">
          <div className="mb-6 flex items-center justify-between"><Brand /><AlertsButton /></div>
          <Navigation />
        </aside>
        <AlertsPanel />
        <CommandPalette />
        <QuickAddDialog />
        {/* celular: lançar fica sempre à mão, no canto da tela */}
        <button
          type="button"
          onClick={() => openQuickAdd()}
          aria-label="Novo lançamento"
          className="fixed bottom-5 right-5 z-30 grid size-14 place-items-center rounded-full bg-primary text-white shadow-lg shadow-brand-900/20 transition-transform hover:bg-primary-hover active:scale-95 md:hidden print:hidden"
        >
          <Plus size={26} aria-hidden />
        </button>

        {/* min-w-0: sem isso, tabelas e gráficos largos esticam a página além da tela no celular */}
        <main id="conteudo" tabIndex={-1} aria-busy={navigating || undefined} className="min-w-0 flex-1 p-4 pb-24 outline-none md:p-6 print:p-0">
          <EmailVerificationBanner />
          <WorkspaceBanner />
          {/* key: ao trocar de área, cada página começa do zero (filtros, formulários e seleções não passam de uma para a outra);
              a seção (primeiro trecho do endereço) faz a página entrar com um esmaecer curto */}
          <div key={`${workspace.kind}:${workspace.id}:${section}`} className="motion-safe:animate-page-in">
            <Outlet />
          </div>
        </main>
      </div>
    </AlertsProvider>
  )
}
