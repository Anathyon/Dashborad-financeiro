import { fireEvent, render, screen } from '@testing-library/react'
import { useBackdropClose } from './useBackdropClose'

function Dialog() {
  const backdropClose = useBackdropClose()
  return <dialog open aria-label="Caixa" {...backdropClose}><input aria-label="Descrição" /></dialog>
}

describe('useBackdropClose', () => {
  const close = vi.fn()
  beforeEach(() => {
    close.mockReset()
    HTMLDialogElement.prototype.close = close
  })

  it('clique no fundo (apertou e soltou fora da caixa) fecha', () => {
    render(<Dialog />)
    const dialog = screen.getByRole('dialog')
    fireEvent.pointerDown(dialog)
    fireEvent.click(dialog)
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('arrasto que começa num campo e termina no fundo não fecha (o texto digitado fica)', () => {
    render(<Dialog />)
    fireEvent.pointerDown(screen.getByLabelText('Descrição'))
    fireEvent.click(screen.getByRole('dialog'))
    expect(close).not.toHaveBeenCalled()
  })

  it('clique dentro da caixa não fecha', () => {
    render(<Dialog />)
    const input = screen.getByLabelText('Descrição')
    fireEvent.pointerDown(input)
    fireEvent.click(input)
    expect(close).not.toHaveBeenCalled()
  })
})
