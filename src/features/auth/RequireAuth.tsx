import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { ConsentGate } from '@/features/legal/ConsentGate'
import { WorkspaceProvider } from '@/features/workspace/WorkspaceProvider'
import { useAuth } from './AuthProvider'

export function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <div className="grid min-h-screen place-items-center text-slate-500">Carregando…</div>
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />
  return <WorkspaceProvider user={user}><Outlet /><ConsentGate /></WorkspaceProvider>
}
