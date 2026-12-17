import { useEffect, useRef, useState } from 'react'
import type { Recurring, Transaction } from '@/db'
import { todayIso } from '@/lib/dates'
import { useCollection, useRepo } from '@/lib/useCollection'
import { planGeneration } from './schedule'

/**
 * Cria os lançamentos das recorrências que já venceram. Roda com o app aberto (ao entrar, ao voltar à aba, na virada do dia),
 * sem servidor: cada ocorrência tem um id fixo (recorrência + data), então rodar duas vezes — ou em dois aparelhos — não duplica.
 * `generatedThrough` guarda até onde já foi criado; o que o usuário apagar depois não volta.
 */
export function useRecurringGenerator() {
  const { items, loading, error, fromCache, repo: recurringRepo } = useCollection<Recurring>('recurring', undefined, { metadata: true })
  const transactions = useRepo<Transaction>('transactions', 'date')
  const [today, setToday] = useState(() => todayIso())
  /** planos já enviados (evita repetir enquanto a gravação não volta no snapshot) */
  const sent = useRef(new Set<string>())

  // o dia virou com o app aberto, ou a aba voltou depois de muito tempo
  useEffect(() => {
    const refresh = () => setToday((t) => { const now = todayIso(); return now === t ? t : now })
    const timer = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [])

  useEffect(() => {
    if (loading || error) return
    // Dados só do cache podem estar defasados: outro aparelho pode ter criado ocorrências que o usuário já apagou aqui.
    // Por isso, com internet, espera a confirmação do servidor; só recorrências recém-criadas (que nunca geraram nada) saem na hora.
    const trusted = !fromCache || !navigator.onLine
    const plan = planGeneration(items.filter((r) => trusted || r.generatedThrough === undefined), today)
    if (plan.advances.length === 0) return
    const key = plan.advances.map((a) => `${a.id}:${a.generatedThrough}`).join('|')
    if (sent.current.has(key)) return
    sent.current.add(key)
    // O avanço só é gravado depois dos lançamentos; se algo falhar no meio, a próxima execução refaz (ids fixos: sem duplicar).
    transactions.bulk(plan.transactions)
      .then(() => Promise.all(plan.advances.map((a) => recurringRepo.update(a.id, { generatedThrough: a.generatedThrough }))))
      .catch(() => sent.current.delete(key))
  }, [items, loading, error, fromCache, today, transactions, recurringRepo])
}
