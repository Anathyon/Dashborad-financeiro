import { act, render, screen } from '@testing-library/react'
import type { User } from 'firebase/auth'

const fake = vi.hoisted(() => ({ emit: null as ((list: { id: string; name: string; role: 'owner' | 'member' }[]) => void) | null }))
vi.mock('@/features/households/households', () => ({
  subscribeMemberships: (_uid: string, cb: typeof fake.emit) => { fake.emit = cb; return () => undefined },
  subscribeOwnMembership: () => () => undefined,
  subscribeHousehold: () => () => undefined,
  forgetMembership: async () => undefined,
  syncMembershipName: async () => undefined,
}))

const { WorkspaceProvider, useWorkspace } = await import('./WorkspaceProvider')
const user = { uid: 'u1' } as User

function Probe() {
  const { workspace, current } = useWorkspace()
  return <p>{workspace.kind}:{workspace.id}:{current?.name ?? '-'}</p>
}
const renderProvider = () => render(<WorkspaceProvider user={user}><Probe /></WorkspaceProvider>)

beforeEach(() => { localStorage.clear(); fake.emit = null })
afterEach(() => { vi.useRealTimers() })

describe('WorkspaceProvider', () => {
  it('sem casa escolhida, abre na hora na área pessoal (não espera a lista de casas)', () => {
    renderProvider()
    expect(screen.getByText('personal:u1:-')).toBeInTheDocument()
    act(() => fake.emit?.([{ id: 'h1', name: 'Casa', role: 'owner' }]))
    expect(screen.getByText('personal:u1:-')).toBeInTheDocument()
  })

  it('com uma casa escolhida, espera a lista e abre a casa', () => {
    localStorage.setItem('findash:workspace:u1', 'h1')
    renderProvider()
    expect(screen.getByText('Carregando…')).toBeInTheDocument()
    act(() => fake.emit?.([{ id: 'h1', name: 'Casa', role: 'member' }]))
    expect(screen.getByText('household:h1:Casa')).toBeInTheDocument()
  })

  it('a espera tem limite: com rede ruim abre na área pessoal e troca quando a lista chega', () => {
    vi.useFakeTimers()
    localStorage.setItem('findash:workspace:u1', 'h1')
    renderProvider()
    expect(screen.getByText('Carregando…')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(5000) })
    expect(screen.getByText('personal:u1:-')).toBeInTheDocument()
    act(() => fake.emit?.([{ id: 'h1', name: 'Casa', role: 'member' }]))
    expect(screen.getByText('household:h1:Casa')).toBeInTheDocument()
  })

  it('casa que não está mais na lista: fica na área pessoal', () => {
    localStorage.setItem('findash:workspace:u1', 'h-antiga')
    renderProvider()
    act(() => fake.emit?.([]))
    expect(screen.getByText('personal:u1:-')).toBeInTheDocument()
  })
})
