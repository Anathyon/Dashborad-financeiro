import { Component, type ReactNode } from 'react'
import { Button } from './ui/primitives'

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="grid min-h-[50vh] place-items-center text-center">
        <div className="space-y-3">
          <h2 className="text-xl font-semibold">Ops, algo quebrou por aqui</h2>
          <p className="text-slate-500">Seus dados estão seguros. Recarregue a página para continuar.</p>
          <Button onClick={() => location.reload()}>Recarregar</Button>
        </div>
      </div>
    )
  }
}
