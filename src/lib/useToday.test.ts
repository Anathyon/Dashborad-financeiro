import { act, renderHook } from '@testing-library/react'
import { useNowOfDay, useToday } from './useToday'

afterEach(() => vi.useRealTimers())

describe('useToday / useNowOfDay: a tela acompanha a virada do dia', () => {
  it('muda à meia-noite (conferido a cada minuto) e não renova à toa no mesmo dia', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(new Date(2026, 11, 31, 23, 58))
    const today = renderHook(() => useToday())
    const now = renderHook(() => useNowOfDay())
    const first = now.result.current
    expect(today.result.current).toBe('2026-12-31')

    act(() => { vi.advanceTimersByTime(60_000) }) // 23h59: mesmo dia
    expect(today.result.current).toBe('2026-12-31')
    expect(now.result.current).toBe(first)

    act(() => { vi.advanceTimersByTime(60_000) }) // 00h00 do dia 1º
    expect(today.result.current).toBe('2027-01-01')
    expect(now.result.current.getFullYear()).toBe(2027)
  })

  it('confere ao voltar para a aba (o intervalo pode ter ficado parado com a aba escondida)', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 22, 10, 0))
    const { result } = renderHook(() => useToday())
    vi.setSystemTime(new Date(2026, 11, 24, 9, 0))
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(result.current).toBe('2026-12-24')
  })
})
