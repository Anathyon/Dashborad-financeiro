import { render, screen } from '@testing-library/react'
import { ConfigError } from './ConfigError'

describe('<ConfigError />', () => {
  it('lista os nomes das variáveis ausentes', () => {
    render(<ConfigError missing={['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_APP_ID']} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Configuração incompleta')
    expect(screen.getByText('VITE_FIREBASE_API_KEY')).toBeInTheDocument()
    expect(screen.getByText('VITE_FIREBASE_APP_ID')).toBeInTheDocument()
  })
})
