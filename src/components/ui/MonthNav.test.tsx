import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MonthNav } from './MonthNav'

describe('<MonthNav />', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 15)) // dezembro de 2026
  })
  afterEach(() => vi.useRealTimers())

  it('mostra o mês por extenso, com inicial maiúscula', () => {
    render(<MonthNav value="2026-12" onChange={() => {}} />)
    expect(screen.getByText('Dezembro de 2026')).toBeInTheDocument()
  })

  it('navega para o mês anterior e o próximo, inclusive na virada do ano', async () => {
    const onChange = vi.fn()
    render(<MonthNav value="2026-12" onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Mês anterior' }))
    expect(onChange).toHaveBeenLastCalledWith('2026-11')
    await userEvent.click(screen.getByRole('button', { name: 'Próximo mês' }))
    expect(onChange).toHaveBeenLastCalledWith('2027-01')
  })

  it('só oferece "Mês atual" quando outro mês está aberto', async () => {
    const onChange = vi.fn()
    const { rerender } = render(<MonthNav value="2026-12" onChange={onChange} />)
    expect(screen.queryByRole('button', { name: 'Mês atual' })).toBeNull()

    rerender(<MonthNav value="2026-09" onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Mês atual' }))
    expect(onChange).toHaveBeenLastCalledWith('2026-12')
  })
})
