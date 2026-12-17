import { Calculator, CreditCard, FileText, Landmark, LayoutDashboard, LogOut, Menu, Moon, Newspaper, Repeat, Settings, Sun, Target, Wallet, X } from 'lucide-react'
import { Fragment, useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Logo } from '@/components/ui/Logo'
import { AlertsButton, AlertsPanel } from '@/features/alerts/AlertsCenter'
import { AlertsProvider } from '@/features/alerts/AlertsProvider'
import { useAuth } from '@/features/auth/AuthProvider'
import { EmailVerificationBanner } from '@/features/auth/EmailVerificationBanner'
import { WorkspaceBanner, WorkspaceSwitcher } from '@/features/households/WorkspaceSwitcher'
import { useRecurringGenerator } from '@/features/recurring/useRecurringGenerator'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { cn } from '@/lib/cn'
import { useTheme } from '@/lib/theme'
import { APP_NAME } from '@/lib/useDocumentTitle'

const links = [
  { to: '/', label: 'Visão geral', icon: LayoutDashboard },
  { to: '/transacoes', label: 'Transações', icon: Wallet },
  { to: '/recorrentes', label: 'Recorrentes', icon: Repeat },
  { to: '/contas', label: 'Contas', icon: CreditCard },
  { to: '/planejamento', label: 'Planejamento', icon: Target },
  { to: '/investimentos', label: 'Investimentos', icon: Landmark },
  { to: '/noticias', label: 'Notícias', icon: Newspaper },
  { to: '/relatorios', label: 'Relatórios', icon: FileText },
  { to: '/calculadoras', label: 'Calculadoras', icon: Calculator },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
]

function Brand() {
  return (
    <div className="flex items-center gap-2">
      <Logo />
      <span className="text-lg font-bold text-brand-700">{APP_NAME}</span>
    </div>
  )
}

/** Atalho claro/escuro (a opção "Do sistema" fica em Configurações → Aparência). */
function ThemeToggle() {
  const { theme, setPreference } = useTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  const Icon = theme === 'dark' ? Sun : Moon
  return (
    <button type="button" onClick={() => setPreference(next)} aria-label={next === 'dark' ? 'Usar tema escuro' : 'Usar tema claro'} title={next === 'dark' ? 'Tema escuro' : 'Tema claro'} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
      <Icon size={16} aria-hidden />
    </button>
  )
}

/** Menu + usuário: o mesmo conteúdo na barra lateral (desktop) e na gaveta (celular). */
function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const { user, displayName, logout } = useAuth()
  return (
    <>
      <WorkspaceSwitcher className="mb-4" />
      <nav aria-label="Principal" className="space-y-1">
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100',
                isActive && 'bg-brand-50 text-brand-700',
              )
            }
          >
            <Icon size={18} aria-hidden /> {label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto border-t border-slate-200 pt-4 text-sm">
        <p className="truncate font-medium">{displayName ?? user?.email}</p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <button type="button" onClick={() => logout()} className="flex items-center gap-2 text-slate-600 hover:text-red-600">
            <LogOut size={16} aria-hidden /> Sair
          </button>
          <ThemeToggle />
        </div>
      </div>
    </>
  )
}

export function AppLayout() {
  const drawer = useRef<HTMLDialogElement>(null)
  const { pathname } = useLocation()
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
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:shadow">
          Pular para o conteúdo
        </a>

        {/* Celular: barra superior com botão de menu (sem ela não havia nenhuma navegação abaixo de md). */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-surface px-4 py-3 md:hidden print:hidden">
          <Brand />
          <div className="flex items-center gap-1">
            <AlertsButton />
            <button type="button" aria-label="Abrir menu" onClick={() => drawer.current?.showModal()} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
              <Menu size={22} aria-hidden />
            </button>
          </div>
        </header>

        <dialog
          ref={drawer}
          aria-label="Menu"
          onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }} // clique no fundo escurecido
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

        {/* min-w-0: sem isso, tabelas e gráficos largos esticam a página além da tela no celular */}
        <main id="conteudo" tabIndex={-1} className="min-w-0 flex-1 p-4 outline-none md:p-6 print:p-0">
          <EmailVerificationBanner />
          <WorkspaceBanner />
          {/* key: ao trocar de área, cada página começa do zero (filtros, formulários e seleções não passam de uma para a outra) */}
          <Fragment key={`${workspace.kind}:${workspace.id}`}><Outlet /></Fragment>
        </main>
      </div>
    </AlertsProvider>
  )
}
