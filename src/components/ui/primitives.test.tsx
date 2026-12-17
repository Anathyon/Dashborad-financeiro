import { render, screen } from '@testing-library/react'
import { Chip, Field, StatCard } from './primitives'

describe('<Field />', () => {
  it('liga o rótulo ao campo e expõe o erro como descrição acessível', () => {
    render(<Field label="E-mail" error="E-mail inválido"><input /></Field>)
    const input = screen.getByLabelText('E-mail')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('E-mail inválido')
    expect(input).toHaveAccessibleName('E-mail') // o texto do erro não vira parte do nome
  })

  it('mostra a dica enquanto não há erro e a troca pelo erro quando ele aparece', () => {
    const { rerender } = render(<Field label="Senha" hint="Mínimo de 8 caracteres"><input /></Field>)
    expect(screen.getByLabelText('Senha')).toHaveAccessibleDescription('Mínimo de 8 caracteres')
    expect(screen.getByLabelText('Senha')).not.toHaveAttribute('aria-invalid')

    rerender(<Field label="Senha" hint="Mínimo de 8 caracteres" error="Senha fraca"><input /></Field>)
    expect(screen.getByLabelText('Senha')).toHaveAccessibleDescription('Senha fraca')
    expect(screen.queryByText('Mínimo de 8 caracteres')).toBeNull()
  })

  it('com o controle embrulhado em outro elemento, o botão ao lado não entra no nome do campo', () => {
    render(
      <Field label="Senha" error="Obrigatória">
        {(a11y) => (
          <div>
            <input {...a11y} type="password" />
            <button type="button" aria-label="Mostrar senha" />
          </div>
        )}
      </Field>,
    )
    const input = screen.getByLabelText('Senha')
    expect(input.tagName).toBe('INPUT')
    expect(input).toHaveAccessibleName('Senha')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Obrigatória')
    expect(screen.getByRole('button', { name: 'Mostrar senha' })).toBeInTheDocument()
  })
})

describe('<StatCard />', () => {
  it('mostra rótulo, valor e dica', () => {
    render(<StatCard label="Taxa de poupança" value="12,0%" hint="% da receita que sobrou" />)
    expect(screen.getByText('Taxa de poupança')).toBeInTheDocument()
    expect(screen.getByText('12,0%')).toBeInTheDocument()
    expect(screen.getByText('% da receita que sobrou')).toBeInTheDocument()
  })

  it('em carregamento esconde o valor e a dica', () => {
    render(<StatCard label="Saldo" value="R$ 1,00" hint="dica" loading />)
    expect(screen.queryByText('R$ 1,00')).toBeNull()
    expect(screen.queryByText('dica')).toBeNull()
  })

  it('variação indica o sentido por sinal e texto, não só por cor', () => {
    const { rerender } = render(<StatCard label="Despesas" value="R$ 10,00" delta={{ pct: 12.5, upIsGood: false, versus: 'vs mês anterior' }} />)
    expect(screen.getByText(/\+12,5\s?%\s+vs mês anterior/)).toBeInTheDocument()

    rerender(<StatCard label="Despesas" value="R$ 10,00" delta={{ pct: -8, upIsGood: false, versus: 'vs mês anterior' }} />)
    expect(screen.getByText(/-8,0\s?%\s+vs mês anterior/)).toBeInTheDocument()

    rerender(<StatCard label="Despesas" value="R$ 10,00" delta={{ pct: 0.01, upIsGood: false, versus: 'vs mês anterior' }} />)
    expect(screen.getByText('Estável vs mês anterior')).toBeInTheDocument()

    rerender(<StatCard label="Despesas" value="R$ 10,00" delta={{ pct: null, upIsGood: false, versus: 'vs mês anterior' }} />)
    expect(screen.getByText('Sem mês anterior para comparar')).toBeInTheDocument()
  })

  it('valores de sete dígitos encolhem a fonte para caber no cartão do celular', () => {
    const { rerender } = render(<StatCard label="Total" value="R$ 1.234.567,80" />)
    expect(screen.getByText('R$ 1.234.567,80')).toHaveClass('text-base')
    rerender(<StatCard label="Total" value="R$ 1.234,56" />)
    expect(screen.getByText('R$ 1.234,56')).toHaveClass('text-xl')
  })
})

describe('<Chip />', () => {
  it('informa o estado ativo a leitores de tela', () => {
    const { rerender } = render(<Chip active>Todas</Chip>)
    expect(screen.getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true')
    rerender(<Chip active={false}>Todas</Chip>)
    expect(screen.getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'false')
  })
})
