import type { ComponentType } from 'react'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { NotFound } from '@/components/NotFound'
import { RouteError } from '@/components/RouteError'
import { shouldRetry } from '@/lib/http'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, Outlet, RouterProvider } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { usePageChange } from '@/components/layout/usePageChange'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { A11yLayer } from '@/features/a11y/A11yPanel'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: shouldRetry,
      // Padrão do React Query ('online'): sem rede a consulta fica PAUSADA, nunca falha, e a tela
      // mostra o carregamento para sempre. Com 'always' ela roda, fetchJson responde "offline" na
      // hora e a tela mostra o aviso com "Tentar novamente"; ao reconectar, tudo é refeito sozinho.
      networkMode: 'always',
    },
  },
})

const lazyPage = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => ({
  lazy: async () => ({ Component: (await load())[name] }),
})

/** Raiz de todas as rotas: cuida do que vale para qualquer troca de página (topo e foco). */
function Root() {
  usePageChange()
  return <Outlet />
}

const router = createBrowserRouter([{ element: <Root />, errorElement: <RouteError />, children: [
  { path: '/login', element: <LoginPage />, errorElement: <RouteError /> },
  // públicas: dá para ler antes de criar a conta
  { path: '/termos', errorElement: <RouteError />, HydrateFallback: () => null, ...lazyPage(() => import('@/features/legal/TermsPage'), 'TermsPage') },
  { path: '/privacidade', errorElement: <RouteError />, HydrateFallback: () => null, ...lazyPage(() => import('@/features/legal/PrivacyPage'), 'PrivacyPage') },
  {
    element: <RequireAuth />,
    errorElement: <RouteError />,
    children: [
      {
        element: <AppLayout />,
        HydrateFallback: () => null,
        // erro numa página mantém o menu lateral e mostra a tela amigável só no conteúdo
        children: [{ errorElement: <RouteError />, children: [
          { index: true, ...lazyPage(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage') },
          { path: 'transacoes', ...lazyPage(() => import('@/features/transactions/TransactionsPage'), 'TransactionsPage') },
          { path: 'recorrentes', ...lazyPage(() => import('@/features/recurring/RecurringPage'), 'RecurringPage') },
          { path: 'importar', ...lazyPage(() => import('@/features/import/ImportPage'), 'ImportPage') },
          { path: 'contas', ...lazyPage(() => import('@/features/accounts/AccountsPage'), 'AccountsPage') },
          { path: 'planejamento', ...lazyPage(() => import('@/features/planning/PlanningPage'), 'PlanningPage') },
          { path: 'investimentos', ...lazyPage(() => import('@/features/investments/InvestmentsPage'), 'InvestmentsPage') },
          { path: 'mercado', ...lazyPage(() => import('@/features/market/MarketPage'), 'MarketPage') },
          { path: 'ativos/:ticker', ...lazyPage(() => import('@/features/market/AssetPage'), 'AssetPage') },
          { path: 'noticias', ...lazyPage(() => import('@/features/news/NewsPage'), 'NewsPage') },
          { path: 'relatorios', ...lazyPage(() => import('@/features/reports/ReportsPage'), 'ReportsPage') },
          { path: 'calculadoras', ...lazyPage(() => import('@/features/calculators/CalculatorsPage'), 'CalculatorsPage') },
          { path: 'configuracoes', ...lazyPage(() => import('@/features/settings/SettingsPage'), 'SettingsPage') },
          { path: 'convite', ...lazyPage(() => import('@/features/households/InvitePage'), 'InvitePage') },
          { path: '*', element: <NotFound /> },
        ] }],
      },
    ],
  },
] }])

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary><AuthProvider><RouterProvider router={router} /></AuthProvider><A11yLayer /></ErrorBoundary>
    </QueryClientProvider>
  )
}
