import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpError } from '@/lib/http'
import { ErrorState } from './primitives'

describe('<ErrorState />', () => {
  it('mostra mensagem amigável e dispara o retry', async () => {
    const onRetry = vi.fn()
    render(<ErrorState error={new HttpError('http', 'x', 429)} onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Limite de consultas atingido')
    await userEvent.click(screen.getByRole('button', { name: /tentar novamente/i }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
  it('não mostra botão sem onRetry', () => {
    render(<ErrorState error={new Error('x')} />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
