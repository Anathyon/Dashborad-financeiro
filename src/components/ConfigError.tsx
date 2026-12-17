/** Mostrado quando faltam variáveis de ambiente do Firebase (em vez de uma tela em branco). */
export function ConfigError({ missing }: { missing: string[] }) {
  return (
    <div role="alert" className="grid min-h-screen place-items-center bg-slate-50 p-6">
      <div className="w-full max-w-lg space-y-4 rounded-2xl bg-surface p-8 ring-1 ring-slate-200">
        <h1 className="text-xl font-semibold">Configuração incompleta</h1>
        <p className="text-sm text-slate-600">
          O app não conseguiu iniciar porque faltam variáveis de ambiente do Firebase:
        </p>
        <ul className="rounded-lg bg-slate-100 p-3 font-mono text-xs">
          {missing.map((name) => <li key={name}>{name}</li>)}
        </ul>
        <p className="text-sm text-slate-600">
          Se você é o responsável pelo deploy: cadastre as variáveis no provedor (ex.: Vercel → Settings → Environment Variables,
          marcando o ambiente Production) e faça um novo deploy, pois elas são embutidas no build.
        </p>
      </div>
    </div>
  )
}
