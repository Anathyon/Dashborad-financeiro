import { Calculator, FileText, Landmark, LogOut, LayoutDashboard, Newspaper, Wallet } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthProvider'
import { cn } from '@/lib/cn'

const links = [
  { to: '/', label: 'Visão geral', icon: LayoutDashboard },
  { to: '/transacoes', label: 'Transações', icon: Wallet },
  { to: '/investimentos', label: 'Investimentos', icon: Landmark },
  { to: '/noticias', label: 'Notícias', icon: Newspaper },
  { to: '/relatorios', label: 'Relatórios', icon: FileText },
  { to: '/calculadoras', label: 'Calculadoras', icon: Calculator },
]

export function AppLayout() {
  const { user, displayName, logout } = useAuth()
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white p-4 md:block">
        <h1 className="mb-6 text-lg font-bold text-brand-700">FinDash</h1>
        <nav className="space-y-1">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100',
                  isActive && 'bg-brand-50 text-brand-700',
                )
              }
            >
              <Icon size={18} /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-8 border-t border-slate-200 pt-4 text-sm">
          <p className="truncate font-medium">{displayName ?? user?.email}</p>
          <button onClick={() => logout()} className="mt-2 flex items-center gap-2 text-slate-500 hover:text-red-600">
            <LogOut size={16} /> Sair
          </button>
        </div>
      </aside>
      <main className="flex-1 p-6"><Outlet /></main>
    </div>
  )
}
