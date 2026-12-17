import { useMemo, useState } from 'react'
import { Card, Field, inputClass } from '@/components/ui/primitives'
import { brDate } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { monthLabel } from '@/lib/month'
import { assetsDeclaration, darfs, incomeSummary, monthlyTax, TAX_BUCKET_LABELS, TAX_RULES, taxYears, type IncomeLine, type MonthTax } from './tax'
import type { Portfolio } from './usePortfolio'

const th = 'py-2 pr-3 font-medium last:pr-0'

function situation(r: MonthTax) {
  if (r.result < 0) return 'Prejuízo (acumula)'
  if (r.exempt) return 'Isento'
  if (r.lossUsed > 0) return `Tributável (abateu ${formatBRL(r.lossUsed)} de prejuízo)`
  return 'Tributável'
}

function IncomeList({ title, lines, empty }: { title: string; lines: IncomeLine[]; empty: string }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
      {lines.length === 0 ? <p className="mt-1 text-sm text-slate-500">{empty}</p> : (
        <ul className="mt-1 divide-y divide-slate-100 text-sm">
          {lines.map((l) => (
            <li key={l.label} className="flex justify-between gap-3 py-2">
              <span>{l.label}{l.withheld > 0 && <span className="block text-xs text-slate-500">IR retido na fonte: {formatBRL(l.withheld)}</span>}</span>
              <span className="tabular-nums">{formatBRL(l.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function TaxTab({ portfolio }: { portfolio: Portfolio }) {
  const { ops, dividends, ledger, today } = portfolio
  const currentYear = Number(today.slice(0, 4))
  const years = taxYears(ops.items, dividends.items, currentYear)
  // a declaração de um ano é entregue no ano seguinte: começa pelo ano passado quando ele tem dados
  const [year, setYear] = useState(() => (years.includes(currentYear - 1) ? currentYear - 1 : currentYear))

  const rows = useMemo(() => monthlyTax(ledger.sales), [ledger.sales])
  const yearRows = rows.filter((r) => r.month.startsWith(`${year}-`))
  const yearDarfs = darfs(rows).filter((d) => d.month.startsWith(`${year}-`))
  const assets = useMemo(() => assetsDeclaration(ops.items, year), [ops.items, year])
  const income = incomeSummary(dividends.items, rows, year)

  return (
    <div className="space-y-6">
      <div role="note" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
        <p className="font-medium">Estimativa para conferência: confira a regra vigente</p>
        <p className="mt-1">
          Os valores seguem as regras de dezembro de 2026 e não substituem o programa da Receita Federal nem um contador.
          Não entram: day trade, a falta de isenção de ETFs e units, o IRRF de 0,005% sobre vendas, ganhos no exterior
          (apurados na declaração anual), resgates de renda fixa (IR retido pelo banco) e outros bens (programa GCAP).
        </p>
      </div>

      <div className="w-48">
        <Field label="Ano">
          <select className={inputClass} value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </Field>
      </div>

      <Card title={`Imposto mensal sobre vendas em ${year}`}>
        <p className="mb-3 text-sm text-slate-600">
          Ações: isentas no mês com vendas até {formatBRL(TAX_RULES.stockExemptSales)}; acima disso, {TAX_RULES.stockPct}% do lucro.
          FII: {TAX_RULES.fiiPct}% do lucro, sem isenção. Cripto: isenta no mês com vendas até {formatBRL(TAX_RULES.cryptoExemptSales)}; acima, de 15% a 22,5%.
          Prejuízo de ações abate lucro futuro de ações; de FII, só de FII.
        </p>
        {yearRows.length === 0 ? <p className="text-sm text-slate-500">Nenhuma venda de ações, FII ou cripto em {year}.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <caption className="sr-only">Vendas e imposto por mês em {year}</caption>
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th scope="col" className={th}>Mês</th>
                  <th scope="col" className={th}>Classe</th>
                  <th scope="col" className={`${th} text-right`}>Vendido</th>
                  <th scope="col" className={`${th} text-right`}>Resultado</th>
                  <th scope="col" className={th}>Situação</th>
                  <th scope="col" className={`${th} text-right`}>Imposto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {yearRows.map((r) => (
                  <tr key={`${r.month}-${r.bucket}`}>
                    <th scope="row" className="py-2 pr-3 text-left font-normal">{monthLabel(r.month)}</th>
                    <td className="pr-3">{TAX_BUCKET_LABELS[r.bucket]}</td>
                    <td className="pr-3 text-right">{formatBRL(r.sales)}</td>
                    <td className={`pr-3 text-right ${r.result >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{formatBRL(r.result)}</td>
                    <td className="pr-3 text-xs">{situation(r)}{r.lossAfter > 0 && <span className="block text-slate-500">Prejuízo a compensar: {formatBRL(r.lossAfter)}</span>}</td>
                    <td className="text-right">{formatBRL(r.tax)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {yearDarfs.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-semibold text-slate-700">DARFs estimados</h3>
            <ul className="mt-1 divide-y divide-slate-100 text-sm">
              {yearDarfs.map((d) => (
                <li key={`${d.month}-${d.code}`} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>
                    Código {d.code} · {monthLabel(d.month)}
                    {d.carried > 0 && <span className="block text-xs text-slate-500">inclui {formatBRL(d.carried)} acumulado de meses anteriores</span>}
                  </span>
                  <span className="tabular-nums">
                    {formatBRL(d.total)}{' '}
                    <span className="text-xs text-slate-500">
                      {d.payable ? `vence ${brDate(d.dueDate)} (confira feriados)` : `abaixo de ${formatBRL(TAX_RULES.minDarf)}: soma ao próximo`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Card title={`Bens e direitos em 31/12/${year}`}>
        <p className="mb-3 text-sm text-slate-600">O IR usa o custo de aquisição (com as taxas), não o valor de mercado. Grupo e código conforme a ficha do IRPF; confira casos especiais.</p>
        {assets.length === 0 ? <p className="text-sm text-slate-500">Nenhum ativo em carteira no fim de {year - 1} ou de {year}.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <caption className="sr-only">Bens e direitos em 31 de dezembro de {year}</caption>
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th scope="col" className={th}>Grupo / código</th>
                  <th scope="col" className={th}>Ativo e discriminação</th>
                  <th scope="col" className={`${th} text-right`}>31/12/{year - 1}</th>
                  <th scope="col" className={`${th} text-right`}>31/12/{year}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {assets.map((a) => (
                  <tr key={a.key}>
                    <td className="py-2 pr-3 whitespace-nowrap">{a.group} / {a.code}<span className="block text-xs text-slate-500 whitespace-normal">{a.codeLabel}</span></td>
                    <th scope="row" className="py-2 pr-3 text-left font-normal"><span className="font-semibold">{a.ticker}</span><span className="block text-xs text-slate-600">{a.description}</span></th>
                    <td className="py-2 pr-3 text-right">{formatBRL(a.previous)}</td>
                    <td className="py-2 text-right">{formatBRL(a.current)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={`Rendimentos de ${year}`}>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <IncomeList title="Isentos e não tributáveis" lines={income.exempt} empty="Nada registrado." />
          <IncomeList title="Tributação exclusiva/definitiva" lines={income.exclusive} empty="Nada registrado." />
        </div>
        {income.other.amount > 0 && (
          <p className="mt-3 text-sm text-slate-600">Outros proventos: {formatBRL(income.other.amount)} (confira no informe de rendimentos em que ficha entram).</p>
        )}
        <p className="mt-3 text-xs text-slate-500">Os valores vêm dos proventos registrados na aba Proventos; o informe da corretora é a fonte oficial.</p>
      </Card>
    </div>
  )
}
