import { Target } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/primitives'
import type { Goal } from '@/db'
import { MAX_AMOUNT } from '@/features/transactions/schema'
import { addMonthsIso, todayIso } from '@/lib/dates'
import { formatBRL } from '@/lib/format'
import { roundMoney } from '@/lib/money'
import { useRepo } from '@/lib/useCollection'

/** Transforma o resultado de uma simulação de juros compostos numa meta do Planejamento (mesmo valor, prazo e rendimento). */
export function SaveAsGoal({ target, saved, annualRate, months }: { target: number; saved: number; annualRate: number; months: number }) {
  const goals = useRepo<Goal>('goals')
  const [state, setState] = useState<'idle' | 'saved' | 'error'>('idle')
  const targetAmount = roundMoney(target)
  const valid = targetAmount > 0 && targetAmount <= MAX_AMOUNT && saved >= 0 && saved <= MAX_AMOUNT && annualRate >= 0 && annualRate <= 100 && months >= 1

  if (!valid) return null
  const save = () => {
    setState('saved') // escrita otimista: a meta já existe no aparelho; se o servidor recusar, o aviso volta
    goals.add({
      name: `Meta de ${formatBRL(targetAmount)}`,
      targetAmount,
      targetDate: addMonthsIso(todayIso(), months),
      savedAmount: roundMoney(saved),
      annualReturnPct: annualRate,
    }).catch(() => setState('error'))
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-50 p-4 ring-1 ring-brand-500/20">
      <Target size={20} className="shrink-0 text-brand-700" aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-slate-700">Quer perseguir esse resultado? Crie uma meta com este valor e prazo e acompanhe o progresso no Planejamento.</p>
      {state === 'saved' ? (
        <p role="status" className="text-sm font-medium text-emerald-700">Meta criada. <Link to="/planejamento" className="underline">Ver no Planejamento</Link></p>
      ) : (
        <Button type="button" onClick={save}>Transformar em meta</Button>
      )}
      {state === 'error' && <p role="alert" className="w-full text-sm text-red-700">Não foi possível criar a meta. Tente de novo.</p>}
    </div>
  )
}
