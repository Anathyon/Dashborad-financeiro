import { render, screen } from '@testing-library/react'
import { RankedBars } from './RankedBars'

const money = (v: number) => `R$ ${v}`

describe('<RankedBars />', () => {
  it('mostra nome, participação e valor em texto: nada depende da barra', () => {
    render(<RankedBars rows={[{ key: 'a', label: 'Moradia', value: 200, note: '80%' }, { key: 'b', label: 'Lazer', value: 50, note: '20%' }]} format={money} />)
    expect(screen.getByText('Moradia')).toBeInTheDocument()
    expect(screen.getByText('80%')).toBeInTheDocument()
    expect(screen.getByText('R$ 200')).toBeInTheDocument()
    expect(screen.getByText('R$ 50')).toBeInTheDocument()
  })

  it('dimensiona as barras pelo maior valor e garante uma largura mínima para valores pequenos', () => {
    const { container } = render(<RankedBars rows={[{ key: 'a', label: 'A', value: 1000 }, { key: 'b', label: 'B', value: 250 }, { key: 'c', label: 'C', value: 1 }]} format={money} />)
    const bars = [...container.querySelectorAll<HTMLElement>('[aria-hidden] > div')]
    expect(bars.map((b) => b.style.width)).toEqual(['100%', '25%', '0.1%'])
    expect(bars[2]!.style.minWidth).toBe('4px') // uma barra de 0,1% some sem isso
  })

  it('sem linhas não quebra', () => {
    const { container } = render(<RankedBars rows={[]} format={money} />)
    expect(container.querySelectorAll('li')).toHaveLength(0)
  })
})
