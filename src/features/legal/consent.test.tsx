import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LEGAL_VERSION } from './legalVersion'

const fake = vi.hoisted(() => ({
  create: vi.fn(async (_id: string, _data: object) => undefined),
  user: null as { uid: string } | null,
  consents: { items: [] as { id: string }[], loading: false, error: null as Error | null, fromCache: false },
}))

vi.mock('@/lib/collection', () => ({ workspaceCollection: () => ({ create: fake.create }) }))
vi.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ user: fake.user, logout: async () => undefined }) }))
vi.mock('@/lib/useCollection', () => ({ useCollection: () => fake.consents }))

/** Cada import novo do módulo equivale a recarregar a página (a memória some, o sessionStorage fica). */
async function freshModules() {
  vi.resetModules()
  const consent = await import('./consent')
  const { ConsentGate } = await import('./ConsentGate')
  return { ...consent, ConsentGate }
}

const renderGate = (Gate: () => React.ReactNode) => render(<MemoryRouter><Gate /></MemoryRouter>)
const dialog = () => screen.queryByRole('dialog', { name: 'Termos de uso e privacidade' })

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.setAttribute('open', '') }
})

beforeEach(() => {
  sessionStorage.clear()
  fake.create.mockClear()
  fake.user = { uid: 'u1' }
  fake.consents = { items: [], loading: false, error: null, fromCache: false }
})

describe('aceite dos termos', () => {
  it('o aceite do cadastro vale depois de recarregar a página na mesma aba', async () => {
    const first = await freshModules()
    await first.recordConsent('u1')
    expect(fake.create).toHaveBeenCalledWith(LEGAL_VERSION, {})
    expect(first.acceptedThisSession('u1')).toBe(true)

    const afterReload = await freshModules()
    expect(afterReload.acceptedThisSession('u1')).toBe(true)
    expect(afterReload.acceptedThisSession('outra-pessoa')).toBe(false)
  })

  it('um aceite de versão anterior guardado na aba não conta', async () => {
    sessionStorage.setItem('findash:aceite:u1', 'versao-antiga')
    const { acceptedThisSession } = await freshModules()
    expect(acceptedThisSession('u1')).toBe(false)
  })

  it('sem sessionStorage, o aceite vale até a página recarregar', async () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado') })
    try {
      const { recordConsent, acceptedThisSession } = await freshModules()
      await recordConsent('u1')
      expect(acceptedThisSession('u1')).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })

  it('aceite perdido num recarregamento: não pede de novo e grava outra vez quando o servidor confirma a falta', async () => {
    sessionStorage.setItem('findash:aceite:u1', LEGAL_VERSION)
    const { ConsentGate } = await freshModules()

    fake.consents = { items: [], loading: false, error: null, fromCache: true }
    const view = renderGate(ConsentGate)
    expect(dialog()).toBeNull()
    expect(fake.create).not.toHaveBeenCalled() // só o cache local: ainda não dá para saber

    fake.consents = { items: [], loading: false, error: null, fromCache: false }
    view.rerender(<MemoryRouter><ConsentGate /></MemoryRouter>)
    expect(dialog()).toBeNull()
    expect(fake.create).toHaveBeenCalledTimes(1)

    // novas respostas do servidor não geram outra gravação
    fake.consents = { items: [], loading: false, error: null, fromCache: false }
    view.rerender(<MemoryRouter><ConsentGate /></MemoryRouter>)
    expect(fake.create).toHaveBeenCalledTimes(1)
  })

  it('um aceite que já apareceu e depois sumiu (conta excluída) não é recriado', async () => {
    sessionStorage.setItem('findash:aceite:u1', LEGAL_VERSION)
    const { ConsentGate } = await freshModules()

    fake.consents = { items: [{ id: LEGAL_VERSION }], loading: false, error: null, fromCache: false }
    const view = renderGate(ConsentGate)

    // exclusão dos dados: o servidor passa a responder sem o aceite
    fake.consents = { items: [], loading: false, error: null, fromCache: false }
    view.rerender(<MemoryRouter><ConsentGate /></MemoryRouter>)
    expect(fake.create).not.toHaveBeenCalled()
    expect(dialog()).toBeNull()
  })

  it('quem não aceitou nesta aba vê o pedido de aceite, e nada é gravado sozinho', async () => {
    const { ConsentGate } = await freshModules()
    renderGate(ConsentGate)
    expect(dialog()).toBeInTheDocument()
    expect(fake.create).not.toHaveBeenCalled()
  })

  it('quem já aceitou a versão vigente não vê o pedido', async () => {
    fake.consents = { items: [{ id: LEGAL_VERSION }], loading: false, error: null, fromCache: false }
    const { ConsentGate } = await freshModules()
    renderGate(ConsentGate)
    expect(dialog()).toBeNull()
    expect(fake.create).not.toHaveBeenCalled()
  })
})
