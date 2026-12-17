import { useSearchParams } from 'react-router-dom'
import { Chip, PageHeader } from '@/components/ui/primitives'
import { AssetSources } from './AssetSources'
import { FinancialReport } from './FinancialReport'

const TABS = [
  ['financeiro', 'Resumo financeiro'],
  ['ativos', 'Fontes dos ativos'],
] as const

export function ReportsPage() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('aba') === 'ativos' ? 'ativos' : 'financeiro'
  const choose = (next: (typeof TABS)[number][0]) => {
    // troca só a aba: o período escolhido no relatório continua na URL
    const p = new URLSearchParams(params)
    if (next === 'financeiro') p.delete('aba')
    else p.set('aba', next)
    setParams(p, { replace: true })
  }

  return (
    <section className="space-y-6">
      <PageHeader title="Relatórios" subtitle="Resumo do período com comparações, e as fontes oficiais dos seus ativos" />
      <div role="group" aria-label="Tipo de relatório" className="flex flex-wrap gap-2 print:hidden">
        {TABS.map(([key, label]) => <Chip key={key} active={tab === key} onClick={() => choose(key)}>{label}</Chip>)}
      </div>
      {tab === 'financeiro' ? <FinancialReport /> : <AssetSources />}
    </section>
  )
}
