import type { ComponentType } from 'react'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { RouteError } from '@/components/RouteError'
import { shouldRetry } from '@/lib/http'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: shouldRetry } },
})

const lazyPage = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => ({
  lazy: async () => ({ Component: (await load())[name] }),
})

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage />, errorElement: <RouteError /> },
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
          { path: 'investimentos', ...lazyPage(() => import('@/features/investments/InvestmentsPage'), 'InvestmentsPage') },
          { path: 'noticias', ...lazyPage(() => import('@/features/news/NewsPage'), 'NewsPage') },
          { path: 'relatorios', ...lazyPage(() => import('@/features/reports/ReportsPage'), 'ReportsPage') },
          { path: 'calculadoras', ...lazyPage(() => import('@/features/calculators/CalculatorsPage'), 'CalculatorsPage') },
          { path: '*', element: <p className="text-slate-500">Página não encontrada.</p> },
        ] }],
      },
    ],
  },
])

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary><AuthProvider><RouterProvider router={router} /></AuthProvider></ErrorBoundary>
    </QueryClientProvider>
  )
}
