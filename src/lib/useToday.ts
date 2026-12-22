import { useEffect, useState } from 'react'
import { todayIso } from './dates'

/** Chama `refresh` a cada minuto e quando a aba volta a ficar visível (o app instalado pode ficar dias aberto). */
function useDayCheck(refresh: () => void) {
  useEffect(() => {
    const timer = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [refresh])
}

/** A data de hoje (aaaa-mm-dd), acompanhando a virada do dia com o app aberto. Só muda de valor quando o dia muda. */
export function useToday(): string {
  const [today, setToday] = useState(todayIso)
  const [refresh] = useState(() => () => setToday((t) => { const now = todayIso(); return now === t ? t : now }))
  useDayCheck(refresh)
  return today
}

/** O momento de referência da tela (para o mês atual, a saudação, a data por extenso): renovado na virada do dia. */
export function useNowOfDay(): Date {
  const [state, setState] = useState(() => ({ day: todayIso(), at: new Date() }))
  const [refresh] = useState(() => () => setState((s) => { const day = todayIso(); return day === s.day ? s : { day, at: new Date() } }))
  useDayCheck(refresh)
  return state.at
}
