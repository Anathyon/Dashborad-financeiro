import { useState } from 'react'
import { useIndicator } from '@/api/queries'
import { Card, NumberField } from '@/components/ui/primitives'
import { formatBRL, formatPct } from '@/lib/format'
import { equivalentCdbPercent, projectFixedIncome } from '../lib/fixed-income'
import { Empty } from './Result'

export function FixedIncomeCalc() {
  const cdiQ = useIndicator('cdi')
  const [amount, setAmount] = useState(10000)
  const [days, setDays] = useState(365)
  const [cdiManual, setCdiManual] = useState<number | null>(null)
  const [cdb, setCdb] = useState(100)
  const [lci, setLci] = useState(90)

  // CDI oficial quando a API responde; o usuário pode sobrescrever (valor manual tem prioridade)
  const cdi = cdiManual ?? (cdiQ.data ? Number(cdiQ.data.value.toFixed(2)) : 10.65)

  const ok = [amount, days, cdi, cdb, lci].every((n) => Number.isFinite(n) && n > 0)
  const a = ok ? projectFixedIncome({ amount, days, cdiAnnualPct: cdi, percentOfCdi: cdb, taxable: true }) : null
  const b = ok ? projectFixedIncome({ amount, days, cdiAnnualPct: cdi, percentOfCdi: lci, taxable: false }) : null

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card title="Parâmetros" className="space-y-3">
        <NumberField label="Valor aplicado" prefix="R$" value={amount} onChange={setAmount} />
        <NumberField label="Prazo" suffix="dias" value={days} onChange={setDays} min={1} />
        <NumberField label="CDI anual" suffix="% a.a." value={cdi} onChange={setCdiManual} />
        <p className="text-xs text-slate-500">{cdiQ.isError ? 'Não foi possível buscar o CDI oficial — informe manualmente.' : cdiQ.data ? `CDI do Banco Central em ${cdiQ.data.date}.` : 'Buscando CDI oficial…'}</p>
        <NumberField label="CDB (tributado)" suffix="% do CDI" value={cdb} onChange={setCdb} />
        <NumberField label="LCI/LCA (isento)" suffix="% do CDI" value={lci} onChange={setLci} />
      </Card>
      <div className="space-y-4 lg:col-span-2">
        {!a || !b ? <Empty>Preencha todos os campos com valores positivos.</Empty> : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[{ t: `CDB ${cdb}% do CDI`, r: a }, { t: `LCI/LCA ${lci}% do CDI`, r: b }].map(({ t, r }) => (
                <Card key={t} title={t} className={r.net === Math.max(a.net, b.net) ? 'ring-2 ring-brand-500' : ''}>
                  <dl className="space-y-1 text-sm tabular-nums">
                    <div className="flex justify-between"><dt>Bruto</dt><dd>{formatBRL(r.gross)}</dd></div>
                    <div className="flex justify-between"><dt>IR ({formatPct(r.irRate, 1)})</dt><dd>− {formatBRL(r.ir)}</dd></div>
                    <div className="flex justify-between text-base font-semibold"><dt>Líquido</dt><dd>{formatBRL(r.net)}</dd></div>
                    <div className="flex justify-between text-slate-500"><dt>Rentab. líquida</dt><dd>{formatPct(r.netReturnPct)} · {formatPct(r.netAnnualPct)} a.a.</dd></div>
                  </dl>
                </Card>
              ))}
            </div>
            <Card>
              <p className="text-sm">
                Para {days} dias, uma LCI/LCA de <strong>{lci}% do CDI</strong> equivale a um CDB de <strong>{formatPct(equivalentCdbPercent(lci, days), 1)} do CDI</strong>.{' '}
                {a.net > b.net ? 'Neste cenário o CDB rende mais.' : a.net < b.net ? 'Neste cenário a LCI/LCA rende mais.' : 'Empate.'}
              </p>
              <p className="mt-2 text-xs text-slate-500">Cálculo simplificado (base 365 dias corridos, CDI constante). Não considera IOF nos primeiros 30 dias.</p>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}
