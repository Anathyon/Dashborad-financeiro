import { useState } from 'react'
import { PageHeader } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { CompoundCalc } from './components/CompoundCalc'
import { FairPriceCalc } from './components/FairPriceCalc'
import { FinancingCalc } from './components/FinancingCalc'
import { FixedIncomeCalc } from './components/FixedIncomeCalc'
import { IndependenceCalc } from './components/IndependenceCalc'

const TABS = [
  { id: 'compound', label: 'Juros compostos', C: CompoundCalc },
  { id: 'fair', label: 'Preço teto / justo', C: FairPriceCalc },
  { id: 'fixed', label: 'Renda fixa', C: FixedIncomeCalc },
  { id: 'independence', label: 'Independência financeira', C: IndependenceCalc },
  { id: 'financing', label: 'Financiamento', C: FinancingCalc },
]

export function CalculatorsPage() {
  const [tab, setTab] = useState(TABS[0].id)
  const { C } = TABS.find((t) => t.id === tab)!
  return (
    <section>
      <PageHeader title="Calculadoras" subtitle="Simuladores para apoiar suas decisões. Resultados são estimativas, não recomendação de investimento." />
      <div className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={cn('rounded-full px-4 py-1.5 text-sm font-medium ring-1', t.id === tab ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50')}>
            {t.label}
          </button>
        ))}
      </div>
      <C />
    </section>
  )
}
