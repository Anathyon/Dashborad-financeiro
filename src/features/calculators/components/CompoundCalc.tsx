import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, NumberField } from '@/components/ui/primitives'
import { formatBRL } from '@/lib/format'
import { simulateCompound } from '../lib/compound-interest'
import { Empty, Stats } from './Result'

export function CompoundCalc() {
  const [initial, setInitial] = useState(1000)
  const [monthly, setMonthly] = useState(500)
  const [rate, setRate] = useState(10)
  const [years, setYears] = useState(10)
  const valid = [initial, monthly, rate, years].every(Number.isFinite) && years > 0 && years <= 80

  const data = useMemo(() => (valid ? simulateCompound({ initial, monthlyContribution: monthly, annualRate: rate, years }) : []), [valid, initial, monthly, rate, years])
  const last = data.at(-1)
  const chart = data.filter((p) => p.month % 12 === 0).map((p) => ({ ...p, year: p.month / 12 }))

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Parâmetros" className="space-y-3">
        <NumberField label="Valor inicial" prefix="R$" value={initial} onChange={setInitial} />
        <NumberField label="Aporte mensal" prefix="R$" value={monthly} onChange={setMonthly} />
        <NumberField label="Taxa de juros anual" suffix="% a.a." value={rate} onChange={setRate} />
        <NumberField label="Período" suffix="anos" value={years} onChange={setYears} min={1} />
      </Card>
      <div className="space-y-4 lg:col-span-2">
        {!last ? <Empty>Preencha os campos (período entre 1 e 80 anos).</Empty> : (
          <>
            <Stats items={[
              { label: 'Valor final', value: formatBRL(last.balance), tone: 'good' },
              { label: 'Total investido', value: formatBRL(last.invested) },
              { label: 'Juros acumulados', value: formatBRL(last.interest), tone: 'good', hint: `${((last.interest / (last.balance || 1)) * 100).toFixed(0)}% do total` },
            ]} />
            <Card title="Evolução do patrimônio">
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={chart}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="year" tickFormatter={(y) => `${y}a`} /><YAxis tickFormatter={(v) => `${Math.round(v / 1000)}k`} width={48} />
                  <Tooltip formatter={(v) => formatBRL(Number(v))} labelFormatter={(y) => `Ano ${y}`} /><Legend />
                  <Area dataKey="invested" name="Investido" stackId="1" stroke="#64748b" fill="#cbd5e1" />
                  <Area dataKey="interest" name="Juros" stackId="1" stroke="#059669" fill="#6ee7b7" />
                </AreaChart>
              </ResponsiveContainer>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}
