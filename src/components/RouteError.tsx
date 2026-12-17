import { useEffect } from 'react'
import { useRouteError } from 'react-router-dom'
import { reportError } from '@/lib/telemetry'
import { Button } from './ui/primitives'

/** Tela de erro de rota (ex.: falha ao carregar uma página por falta de internet ou após novo deploy). */
export function RouteError() {
  const error = useRouteError()
  const offline = typeof navigator !== 'undefined' && !navigator.onLine
  const chunk = error instanceof TypeError && /dynamically imported module|Importing a module script failed|Loading chunk/i.test(error.message)
  // falta de rede e arquivo de versão antiga não são defeitos do app: não vão para o monitor
  useEffect(() => { if (!offline && !chunk) reportError(error, 'rota') }, [error, offline, chunk])

  return (
    <div role="alert" className="grid min-h-[50vh] place-items-center p-6 text-center">
      <div className="max-w-md space-y-3">
        <h2 className="text-xl font-semibold">
          {offline ? 'Você está sem conexão' : chunk ? 'Não foi possível carregar esta página' : 'Algo deu errado por aqui'}
        </h2>
        <p className="text-slate-500">
          {offline
            ? 'Conecte-se à internet e tente novamente.'
            : chunk
              ? 'Pode ser uma instabilidade de rede ou uma nova versão do app. Recarregar costuma resolver.'
              : 'Seus dados estão seguros. Tente recarregar a página.'}
        </p>
        <div className="flex justify-center gap-2">
          <Button onClick={() => location.reload()}>Recarregar</Button>
          <Button variant="ghost" onClick={() => location.assign('/')}>Ir para o início</Button>
        </div>
      </div>
    </div>
  )
}
