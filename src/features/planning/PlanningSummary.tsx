import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/primitives'
import type { Goal } from '@/db'
import { todayIso } from '@/lib/dates'
import { BudgetBar } from './BudgetsCard'
import type { BudgetRow } from './budgets'
import { goalCurrent, goalProgress } from './goals'
import { GoalProgressView } from './GoalsCard'

const link = 'text-sm font-medium text-brand-700 hover:underline'

/** Resumo do orçamento do mês para a visão geral: os mais consumidos primeiro, com aviso a partir de 80%. */
export function BudgetSummaryCard({ rows, hasExpenses, loading }: { rows: BudgetRow[]; hasExpenses: boolean; loading: boolean }) {
  const alerts = rows.filter((r) => r.level !== 'ok').length
  const shown = rows.slice(0, 4)
  return (
    <Card title="Orçamento do mês" action={<Link to="/planejamento" className={link}>Ver planejamento</Link>}>
      {loading ? <p className="text-sm text-slate-500">Carregando…</p> : rows.length === 0 ? (
        <p className="text-sm text-slate-500">
          {hasExpenses ? 'Defina um limite mensal por categoria e acompanhe aqui quanto já foi gasto.' : 'Sem orçamentos. Defina limites por categoria em Planejamento.'}
          {' '}<Link to="/planejamento" className={link}>Definir orçamento</Link>
        </p>
      ) : (
        <>
          {alerts > 0 && <p role="status" className="mb-3 text-sm font-medium text-amber-700">{alerts} {alerts === 1 ? 'categoria passou' : 'categorias passaram'} de 80% do limite</p>}
          <ul className="space-y-4" aria-label="Orçamentos mais consumidos">
            {shown.map((r) => <li key={r.budget.id}><BudgetBar row={r} /></li>)}
          </ul>
          {rows.length > shown.length && <p className="mt-3 text-xs text-slate-500">+ {rows.length - shown.length} {rows.length - shown.length === 1 ? 'outro orçamento' : 'outros orçamentos'}</p>}
        </>
      )}
    </Card>
  )
}

/** Resumo das metas para a visão geral (até 3). Some quando não há metas. */
export function GoalSummaryCard({ goals, accountBrl }: { goals: Goal[]; accountBrl: ReadonlyMap<string, number> }) {
  if (goals.length === 0) return null
  const today = todayIso()
  return (
    <Card title="Metas" action={<Link to="/planejamento" className={link}>Ver todas</Link>}>
      <ul className="space-y-4" aria-label="Progresso das metas">
        {goals.slice(0, 3).map((g) => <li key={g.id}><GoalProgressView goal={g} progress={goalProgress(g, goalCurrent(g, accountBrl), today)} /></li>)}
      </ul>
    </Card>
  )
}
