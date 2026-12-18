import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { format } from 'date-fns'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { looksLikeB3Ticker, matchCommands, orderByGroup, type CommandItem } from './commands'
import { isPaletteShortcut, isQuickAddShortcut, openPalette, openQuickAdd, QUICK_ADD_EVENT } from './events'

const fake = vi.hoisted(() => ({
  add: vi.fn(),
  search: { data: undefined as { symbol: string; name: string }[] | undefined, searchable: false, typing: false, isFetching: false },
}))
vi.mock('@/lib/useCollection', () => ({ useRepo: () => ({ add: fake.add }) }))
vi.mock('@/features/accounts/useAccounts', () => ({ useAccounts: () => ({ accounts: [] }) }))
vi.mock('@/features/categories/useCategories', () => ({ useCategories: () => ({ custom: [] }) }))
vi.mock('@/features/market/useMarket', () => ({ useAssetSearch: () => fake.search }))

const { CommandPalette } = await import('./CommandPalette')
const { QuickAddDialog } = await import('./QuickAddDialog')

beforeAll(() => {
  // o jsdom não abre <dialog> modal: o mínimo para os testes
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')) }
  Element.prototype.scrollIntoView = () => {}
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
})

beforeEach(() => {
  fake.add.mockReset().mockResolvedValue(undefined)
  fake.search = { data: undefined, searchable: false, typing: false, isFetching: false }
})

const items: CommandItem[] = [
  { id: 'a', group: 'Páginas', label: 'Transações', keywords: 'Dia a dia' },
  { id: 'b', group: 'Páginas', label: 'Investimentos', keywords: 'Investir' },
  { id: 'c', group: 'Ações', label: 'Nova despesa', keywords: 'lançamento gasto transação' },
  { id: 'd', group: 'Páginas', label: 'Mercado', keywords: 'Investir' },
]

describe('filtro da busca rápida', () => {
  it('ignora acentos e maiúsculas e exige todas as palavras', () => {
    expect(matchCommands(items, 'TRANSAÇ').map((i) => i.id)).toEqual(['a', 'c'])
    expect(matchCommands(items, 'transac').map((i) => i.id)).toEqual(['a', 'c'])
    expect(matchCommands(items, 'investir merc').map((i) => i.id)).toEqual(['d'])
    expect(matchCommands(items, '   ')).toHaveLength(4)
    expect(matchCommands(items, 'xyz')).toEqual([])
  })

  it('quem começa com o texto vem primeiro', () => {
    expect(matchCommands(items, 'invest').map((i) => i.id)).toEqual(['b', 'd'])
    expect(matchCommands(items, 'merc').map((i) => i.id)).toEqual(['d'])
  })

  it('agrupa na ordem Páginas, Ações, Ativos', () => {
    const mixed: CommandItem[] = [{ id: 'x', group: 'Ativos', label: 'PETR4' }, { id: 'y', group: 'Ações', label: 'Nova receita' }, { id: 'z', group: 'Páginas', label: 'Contas' }]
    expect(orderByGroup(mixed).map((i) => i.id)).toEqual(['z', 'y', 'x'])
  })

  it('reconhece códigos completos da B3', () => {
    for (const t of ['PETR4', 'hglg11', 'B3SA3', 'AAPL34', 'PETR4F']) expect(looksLikeB3Ticker(t)).toBe(true)
    for (const t of ['PETR', 'VALE', '123456', 'PETR44X', 'PE4']) expect(looksLikeB3Ticker(t)).toBe(false)
  })
})

describe('atalhos', () => {
  const keys = { key: '', code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }
  it('Ctrl + K ou ⌘ + K abre a busca', () => {
    expect(isPaletteShortcut({ ...keys, key: 'k', ctrlKey: true })).toBe(true)
    expect(isPaletteShortcut({ ...keys, key: 'K', metaKey: true })).toBe(true)
    expect(isPaletteShortcut({ ...keys, key: 'k', ctrlKey: true, shiftKey: true })).toBe(false)
    expect(isPaletteShortcut({ ...keys, key: 'k' })).toBe(false)
  })
  it('Alt + Shift + N abre o lançamento (pela tecla física, que não muda com o layout)', () => {
    expect(isQuickAddShortcut({ ...keys, key: 'Ñ', code: 'KeyN', altKey: true, shiftKey: true })).toBe(true)
    expect(isQuickAddShortcut({ ...keys, code: 'KeyN', altKey: true })).toBe(false)
    expect(isQuickAddShortcut({ ...keys, code: 'KeyN', altKey: true, shiftKey: true, ctrlKey: true })).toBe(false)
  })
})

function Where() {
  const { pathname } = useLocation()
  return <p data-testid="local">{pathname}</p>
}

const renderPalette = () => render(
  <MemoryRouter initialEntries={['/']}>
    <CommandPalette />
    <Routes><Route path="*" element={<Where />} /></Routes>
  </MemoryRouter>,
)

describe('busca rápida (Ctrl + K)', () => {
  it('abre pelo atalho, filtra e leva à página escolhida com as setas e o Enter', async () => {
    renderPalette()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const input = await screen.findByRole('combobox', { name: 'Buscar páginas, ações e ativos' })
    await waitFor(() => expect(input).toHaveFocus())
    fireEvent.change(input, { target: { value: 'invest' } })
    const options = screen.getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['InvestimentosInvestir', 'MercadoInvestir', 'NotíciasInvestir'])
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
    expect(input).toHaveAttribute('aria-activedescendant', options[0]!.id)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByTestId('local')).toHaveTextContent('/mercado')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument() // fechou
  })

  it('abre um ativo pelo código e mostra o que a busca de ativos encontrou', async () => {
    fake.search = { data: [{ symbol: 'PETR4', name: 'Petrobras PN' }, { symbol: 'PETR3', name: 'Petrobras ON' }], searchable: true, typing: false, isFetching: false }
    renderPalette()
    openPalette()
    const input = await screen.findByRole('combobox')
    fireEvent.change(input, { target: { value: 'petr4' } })
    // o código digitado vira "Abrir PETR4"; o mesmo código não se repete entre os resultados da busca
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Abrir PETR4', 'PETR3Petrobras ON'])
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByTestId('local')).toHaveTextContent('/ativos/PETR4')
  })

  it('ações: "Nova receita" fecha a busca e pede o lançamento rápido', async () => {
    const opened = vi.fn()
    window.addEventListener(QUICK_ADD_EVENT, (e) => opened((e as CustomEvent).detail), { once: true })
    renderPalette()
    openPalette()
    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'receita' } })
    fireEvent.click(screen.getByRole('option', { name: 'Nova receita' }))
    expect(opened).toHaveBeenCalledWith('income')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('sem resultados, explica o que dá para buscar', async () => {
    renderPalette()
    openPalette()
    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'zzz' } })
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByText(/Nada encontrado para “zzz”/)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum resultado')
  })
})

describe('lançamento rápido', () => {
  it('lança uma receita com o essencial e deixa pronto para a próxima', async () => {
    render(<MemoryRouter><QuickAddDialog /></MemoryRouter>)
    openQuickAdd('income')
    const description = await screen.findByLabelText('Descrição')
    await waitFor(() => expect(description).toHaveFocus())
    expect(screen.getByRole('button', { name: 'Receita' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.input(description, { target: { value: 'Salário' } })
    fireEvent.input(screen.getByLabelText('Valor (R$)'), { target: { value: '5000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lançar' }))

    await waitFor(() => expect(fake.add).toHaveBeenCalledTimes(1))
    expect(fake.add).toHaveBeenCalledWith({ type: 'income', description: 'Salário', amount: 5000, category: 'Salário', date: format(new Date(), 'yyyy-MM-dd'), accountId: undefined })
    expect(await screen.findByRole('status')).toHaveTextContent('“Salário” foi lançado')
    await waitFor(() => expect(screen.getByLabelText('Descrição')).toHaveValue(''))
    expect(screen.getByRole('button', { name: 'Concluir' })).toBeInTheDocument()
  })

  it('valida antes de gravar', async () => {
    render(<MemoryRouter><QuickAddDialog /></MemoryRouter>)
    openQuickAdd()
    fireEvent.click(await screen.findByRole('button', { name: 'Lançar' }))
    expect(await screen.findByText('Descreva a transação (mínimo 2 caracteres)')).toBeInTheDocument()
    expect(fake.add).not.toHaveBeenCalled()
  })
})
