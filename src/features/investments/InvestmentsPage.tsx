import { useSearchParams } from 'react-router-dom'
import { Chip, PageHeader } from '@/components/ui/primitives'
import { DividendsTab } from './DividendsTab'
import { EvolutionTab } from './EvolutionTab'
import { PortfolioTab } from './PortfolioTab'
import { TaxTab } from './TaxTab'
import { usePortfolio } from './usePortfolio'

const TABS = [
  ['carteira', 'Carteira'],
  ['proventos', 'Proventos'],
  ['evolucao', 'Evolução'],
  ['ir', 'Imposto de renda'],
] as const
type Tab = (typeof TABS)[number][0]

const isTab = (v: string | null): v is Tab => TABS.some(([key]) => key === v)

export function InvestmentsPage() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('aba')
  const tab: Tab = isTab(raw) ? raw : 'carteira'
  const choose = (next: Tab) => {
    const p = new URLSearchParams(params)
    if (next === 'carteira') p.delete('aba')
    else p.set('aba', next)
    setParams(p, { replace: true })
  }
  // um só carregamento para todas as abas: trocar de aba não refaz as consultas nem perde as cotações
  const portfolio = usePortfolio()

  return (
    <section className="space-y-6">
      <PageHeader title="Investimentos" subtitle="Carteira com cotações, proventos, evolução e apoio ao imposto de renda" />
      <div role="group" aria-label="Seção de investimentos" className="flex flex-wrap gap-2 print:hidden">
        {TABS.map(([key, label]) => <Chip key={key} active={tab === key} onClick={() => choose(key)}>{label}</Chip>)}
      </div>
      {tab === 'carteira' && <PortfolioTab portfolio={portfolio} />}
      {tab === 'proventos' && <DividendsTab portfolio={portfolio} />}
      {tab === 'evolucao' && <EvolutionTab portfolio={portfolio} />}
      {tab === 'ir' && <TaxTab portfolio={portfolio} />}
    </section>
  )
}
