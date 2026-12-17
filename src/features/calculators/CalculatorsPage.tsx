import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Chip, PageHeader } from '@/components/ui/primitives'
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

/** Número vindo do endereço (ex.: ?inicial=3000); inválido ou ausente vira undefined e a calculadora usa o valor padrão. */
const fromQuery = (v: string | null) => { const n = v === null || v.trim() === '' ? NaN : Number(v); return Number.isFinite(n) && n >= 0 ? n : undefined }

export function CalculatorsPage() {
  // as metas do Planejamento abrem a calculadora já preenchida: /calculadoras?aba=compound&inicial=…&mensal=…&taxa=…&anos=…
  const [params] = useSearchParams()
  const [tab, setTab] = useState(() => TABS.find((t) => t.id === params.get('aba'))?.id ?? TABS[0]!.id)
  const [prefill] = useState(() => ({ initial: fromQuery(params.get('inicial')), monthly: fromQuery(params.get('mensal')), rate: fromQuery(params.get('taxa')), years: fromQuery(params.get('anos')) }))
  const { C } = TABS.find((t) => t.id === tab)!
  return (
    <section>
      <PageHeader title="Calculadoras" subtitle="Simuladores para apoiar suas decisões. Resultados são estimativas, não recomendação de investimento." />
      <div className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => <Chip key={t.id} active={t.id === tab} onClick={() => setTab(t.id)}>{t.label}</Chip>)}
      </div>
      {tab === 'compound' ? <CompoundCalc defaults={prefill} /> : <C />}
    </section>
  )
}
