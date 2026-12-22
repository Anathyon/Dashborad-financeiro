import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import type { Period } from '@/lib/period'
import { DateRangeFields } from './DateRangeFields'

function Harness({ onChange }: { onChange: (p: Period) => void }) {
  const [value, setValue] = useState<Period>({ from: '2026-12-01', to: '2026-12-31' })
  return <DateRangeFields value={value} onChange={(p) => { setValue(p); onChange(p) }} />
}

describe('DateRangeFields', () => {
  it('digitando o ano, os valores intermediários não viram período nem trocam os campos de lugar', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const until = screen.getByLabelText('Até')
    for (const v of ['0002-01-31', '0020-01-31', '0202-01-31']) fireEvent.change(until, { target: { value: v } })
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByLabelText('De')).toHaveValue('2026-12-01')
    fireEvent.change(until, { target: { value: '2027-01-31' } })
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-12-01', to: '2027-01-31' })
  })

  it('datas invertidas trocam de lugar ao sair do campo', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const from = screen.getByLabelText('De')
    fireEvent.change(from, { target: { value: '2027-02-10' } })
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.blur(from)
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-12-31', to: '2027-02-10' })
    expect(screen.getByLabelText('De')).toHaveValue('2026-12-31')
  })

  it('data apagada volta à anterior ao sair do campo', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const from = screen.getByLabelText('De')
    fireEvent.change(from, { target: { value: '' } })
    fireEvent.blur(from)
    expect(onChange).not.toHaveBeenCalled()
    expect(from).toHaveValue('2026-12-01')
  })
})
