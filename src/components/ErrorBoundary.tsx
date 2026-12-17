import { Component, type ErrorInfo, type ReactNode } from 'react'
import { reportError } from '@/lib/telemetry'
import { Button } from './ui/primitives'

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  // Sem isto o erro some sem deixar rastro: vai para o console e, se configurado, para o Sentry.
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack)
    reportError(error, 'tela')
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="grid min-h-[50vh] place-items-center text-center">
        <div className="space-y-3">
          <h2 className="text-xl font-semibold">Ops, algo quebrou por aqui</h2>
          <p className="text-slate-500">Seus dados estão seguros. Recarregue a página para continuar.</p>
          <Button onClick={() => location.reload()}>Recarregar</Button>
        </div>
      </div>
    )
  }
}
