import { Calculator, CandlestickChart, CreditCard, FileText, Landmark, LayoutDashboard, Newspaper, Repeat, Settings, Target, Wallet, type LucideIcon } from 'lucide-react'

export type NavItem = { to: string; label: string; icon: LucideIcon }

/** Menu em grupos pelo que a pessoa quer fazer: o dia a dia, planejar ou investir. */
export const NAV_GROUPS: { label?: string; items: NavItem[] }[] = [
  { items: [{ to: '/', label: 'Visão geral', icon: LayoutDashboard }] },
  { label: 'Dia a dia', items: [
    { to: '/transacoes', label: 'Transações', icon: Wallet },
    { to: '/recorrentes', label: 'Recorrentes', icon: Repeat },
    { to: '/contas', label: 'Contas', icon: CreditCard },
  ] },
  { label: 'Planejar', items: [
    { to: '/planejamento', label: 'Planejamento', icon: Target },
    { to: '/relatorios', label: 'Relatórios', icon: FileText },
    { to: '/calculadoras', label: 'Calculadoras', icon: Calculator },
  ] },
  { label: 'Investir', items: [
    { to: '/investimentos', label: 'Investimentos', icon: Landmark },
    { to: '/mercado', label: 'Mercado', icon: CandlestickChart },
    { to: '/noticias', label: 'Notícias', icon: Newspaper },
  ] },
  { items: [{ to: '/configuracoes', label: 'Configurações', icon: Settings }] },
]
