import { useState } from 'react'
import { Card, NumberField } from '@/components/ui/primitives'
import { formatBRL } from '@/lib/format'
import { monthsToTarget, requiredWealth } from '../lib/independence'
import { Empty, Stats } from './Result'

export function IndependenceCalc() {
  const [income, setIncome] = useState(5000)
  const [current, setCurrent] = useState(20000)
  const [monthly, setMonthly] = useState(1500)
  const [real, setReal] = useState(5)
  const ok = [income, current, monthly, real].every(Number.isFinite)
  const target = ok ? requiredWealth(income, real) : null
  const months = target ? monthsToTarget({ current, monthlyContribution: monthly, realAnnualRatePct: real, target }) : null

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card title="Parâmetros" className="space-y-3">
        <NumberField label="Renda mensal desejada (valores de hoje)" prefix="R$" value={income} onChange={setIncome} />
        <NumberField label="Patrimônio atual" prefix="R$" value={current} onChange={setCurrent} />
        <NumberField label="Aporte mensal" prefix="R$" value={monthly} onChange={setMonthly} />
        <NumberField label="Retorno real anual (acima da inflação)" suffix="% a.a." value={real} onChange={setReal} />
      </Card>
      <div className="space-y-4 lg:col-span-2">
        {!target ? <Empty>Informe uma renda desejada e um retorno real maior que zero.</Empty> : (
          <>
            <Stats items={[
              { label: 'Patrimônio necessário', value: formatBRL(target), hint: 'Para viver só dos rendimentos' },
              { label: 'Tempo estimado', value: months === null ? 'Mais de 100 anos' : months === 0 ? 'Já atingido 🎉' : `${Math.floor(months / 12)} anos e ${months % 12} meses`, tone: months === null ? 'bad' : 'good' },
              { label: 'Faltam', value: formatBRL(Math.max(0, target - current)) },
            ]} />
            <Card><p className="text-sm text-slate-600">Cálculo em valores reais: o retorno informado já desconta a inflação, então a renda desejada mantém o poder de compra de hoje.</p></Card>
          </>
        )}
      </div>
    </div>
  )
}
