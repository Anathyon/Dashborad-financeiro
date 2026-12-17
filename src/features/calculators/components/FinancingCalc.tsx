import { useMemo, useState } from 'react'
import { Card, Field, inputClass, NumberField } from '@/components/ui/primitives'
import { formatBRL } from '@/lib/format'
import { simulateFinancing, type AmortizationSystem } from '../lib/financing'
import { Empty, Stats } from './Result'

export function FinancingCalc() {
  const [principal, setPrincipal] = useState(300000)
  const [rate, setRate] = useState(11)
  const [months, setMonths] = useState(360)
  const [system, setSystem] = useState<AmortizationSystem>('price')
  const [showAll, setShowAll] = useState(false)
  const ok = [principal, rate, months].every(Number.isFinite) && principal > 0 && months >= 1 && months <= 600
  const r = useMemo(() => (ok ? simulateFinancing({ principal, annualRate: rate, months: Math.round(months), system }) : null), [ok, principal, rate, months, system])

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card title="Parâmetros" className="space-y-3">
        <NumberField label="Valor financiado" prefix="R$" value={principal} onChange={setPrincipal} />
        <NumberField label="Taxa de juros efetiva" suffix="% a.a." value={rate} onChange={setRate} />
        <NumberField label="Prazo" suffix="meses" value={months} onChange={setMonths} min={1} step="1" />
        <Field label="Sistema"><select className={inputClass} value={system} onChange={(e) => setSystem(e.target.value as AmortizationSystem)}>
          <option value="price">Price (parcelas fixas)</option><option value="sac">SAC (parcelas decrescentes)</option></select></Field>
      </Card>
      <div className="space-y-4 lg:col-span-2">
        {!r ? <Empty>Informe valor positivo e prazo entre 1 e 600 meses.</Empty> : (
          <>
            <Stats items={[
              { label: system === 'price' ? 'Parcela' : 'Primeira parcela', value: formatBRL(r.installments[0]?.payment ?? NaN) },
              { label: 'Total pago', value: formatBRL(r.totalPaid) },
              { label: 'Total de juros', value: formatBRL(r.totalInterest), tone: 'bad' },
            ]} />
            <Card title="Evolução das parcelas">
              <div className="max-h-80 overflow-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead className="sticky top-0 bg-surface text-left text-xs text-slate-500"><tr><th className="py-2">#</th><th>Parcela</th><th>Juros</th><th>Amortização</th><th>Saldo</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {(showAll ? r.installments : r.installments.slice(0, 12)).map((i) => (
                      <tr key={i.n}><td className="py-1.5">{i.n}</td><td>{formatBRL(i.payment)}</td><td>{formatBRL(i.interest)}</td><td>{formatBRL(i.amortization)}</td><td>{formatBRL(i.balance)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {r.installments.length > 12 && <button className="mt-2 text-sm text-brand-700 underline" onClick={() => setShowAll(!showAll)}>{showAll ? 'Mostrar menos' : `Ver todas as ${r.installments.length} parcelas`}</button>}
              <p className="mt-2 text-xs text-slate-500">Simulação sem seguros, taxas e correção monetária (TR/IPCA).</p>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}
