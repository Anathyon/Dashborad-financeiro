import { act, fireEvent, render, screen } from '@testing-library/react'
import type { MultiFactorResolver, User } from 'firebase/auth'

// O emulador do Firebase não tem TOTP: o SDK é simulado aqui, com o mesmo contrato da biblioteca real.
const fake = vi.hoisted(() => {
  import.meta.env.VITE_ENABLE_TOTP = 'true'
  type Factor = { uid: string; factorId: string; displayName?: string; enrollmentTime: string }
  const mf = {
    enrolledFactors: [] as Factor[],
    getSession: vi.fn(async () => 'SESSION'),
    enroll: vi.fn(async (_assertion: unknown, displayName: string) => {
      mf.enrolledFactors = [{ uid: 'f-totp', factorId: 'totp', displayName, enrollmentTime: 'Wed, 16 Dec 2026 12:00:00 GMT' }]
    }),
    unenroll: vi.fn(async (factor: Factor) => { mf.enrolledFactors = mf.enrolledFactors.filter((f) => f !== factor) }),
  }
  const secret = { secretKey: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', generateQrCodeUrl: vi.fn((account: string, issuer: string) => `otpauth://totp/${issuer}:${account}?secret=X`) }
  return { mf, secret }
})

vi.mock('@/lib/firebase', () => ({ auth: { name: 'auth' }, firestore: {} }))
vi.mock('firebase/auth', () => ({
  getMultiFactorResolver: vi.fn((_auth: unknown, error: { resolver: unknown }) => error.resolver),
  multiFactor: vi.fn(() => fake.mf),
  TotpMultiFactorGenerator: {
    FACTOR_ID: 'totp',
    generateSecret: vi.fn(async () => fake.secret),
    assertionForEnrollment: vi.fn((secret: unknown, code: string) => ({ kind: 'enroll', secret, code })),
    assertionForSignIn: vi.fn((uid: string, code: string) => ({ kind: 'sign-in', uid, code })),
  },
  EmailAuthProvider: { credential: vi.fn((email: string, password: string) => ({ email, password })) },
  GoogleAuthProvider: function GoogleAuthProvider() {},
  reauthenticateWithCredential: vi.fn(async () => ({})),
  reauthenticateWithPopup: vi.fn(async () => ({})),
  deleteUser: vi.fn(),
}))

const auth = vi.hoisted(() => ({ value: { user: null as unknown, needsEmailVerification: false } }))
vi.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => auth.value }))

const firebaseAuth = await import('firebase/auth')
const mfa = await import('./mfa')
const { reauthenticate } = await import('@/features/account/accountData')
const { TotpLoginStep } = await import('./TotpLoginStep')
const { SecurityCard } = await import('@/features/settings/SecurityCard')

const user = { uid: 'u1', email: 'ana@exemplo.com', providerData: [{ providerId: 'password' }] } as unknown as User
const coded = (code: string, extra: object = {}) => Object.assign(new Error(code), { code, ...extra })
const resolverWith = (factorIds: string[], resolveSignIn = vi.fn(async () => ({}))) =>
  ({ hints: factorIds.map((factorId, i) => ({ uid: `h${i}`, factorId })), resolveSignIn }) as unknown as MultiFactorResolver & { resolveSignIn: ReturnType<typeof vi.fn> }

beforeAll(() => {
  // jsdom não implementa <dialog> modal
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) }
})
beforeEach(() => {
  fake.mf.enrolledFactors = []
  vi.clearAllMocks()
  auth.value = { user, needsEmailVerification: false }
})

describe('utilitários do código', () => {
  it('limpa, valida e formata', () => {
    expect(mfa.cleanCode(' 123 456 ')).toBe('123456')
    expect(mfa.cleanCode('12a34567')).toBe('123456')
    expect(mfa.isValidCode('123456')).toBe(true)
    expect(mfa.isValidCode('12345')).toBe(false)
    expect(mfa.formatSecretKey('ABCDEFGHIJ')).toBe('ABCD EFGH IJ')
    expect(mfa.formatSecretKey('ABCDEFGH')).toBe('ABCD EFGH')
  })
})

describe('segunda etapa do login', () => {
  it('reconhece o pedido de código só quando a conta tem aplicativo autenticador', () => {
    expect(mfa.totpChallenge(coded('auth/invalid-credential'))).toBeNull()
    const resolver = resolverWith(['totp'])
    expect(mfa.totpChallenge(coded('auth/multi-factor-auth-required', { resolver }))).toBe(resolver)
    expect(() => mfa.totpChallenge(coded('auth/multi-factor-auth-required', { resolver: resolverWith(['phone']) })))
      .toThrow(expect.objectContaining({ code: 'findash/mfa-unsupported' }))
  })

  it('conclui com o código do fator TOTP', async () => {
    const resolver = resolverWith(['phone', 'totp'])
    await mfa.resolveTotp(resolver, '123456')
    expect(firebaseAuth.TotpMultiFactorGenerator.assertionForSignIn).toHaveBeenCalledWith('h1', '123456')
    expect(resolver.resolveSignIn).toHaveBeenCalledWith({ kind: 'sign-in', uid: 'h1', code: '123456' })
  })

  it('tela: código certo entra; errado mostra o erro e limpa o campo', async () => {
    const resolveSignIn = vi.fn()
      .mockRejectedValueOnce(coded('auth/invalid-verification-code'))
      .mockResolvedValueOnce({})
    const onDone = vi.fn()
    const onBack = vi.fn()
    render(<TotpLoginStep resolver={resolverWith(['totp'], resolveSignIn)} onBack={onBack} onDone={onDone} />)
    const field = screen.getByLabelText('Código do aplicativo autenticador')
    expect(field).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe os 6 dígitos')
    expect(resolveSignIn).not.toHaveBeenCalled()

    fireEvent.change(field, { target: { value: '111 111' } })
    expect(field).toHaveValue('111111')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('Código incorreto')
    expect(field).toHaveValue('')

    fireEvent.change(field, { target: { value: '222222' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(onDone).toHaveBeenCalledTimes(1)
    // entrou: a tela fica travada até a navegação
    expect(screen.getByRole('button', { name: 'Confirmando…' })).toBeDisabled()
  })

  it('tela: pedido de código expirado volta ao login com o aviso', async () => {
    const onBack = vi.fn()
    render(<TotpLoginStep resolver={resolverWith(['totp'], vi.fn().mockRejectedValue(coded('auth/invalid-multi-factor-session')))} onBack={onBack} onDone={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Código do aplicativo autenticador'), { target: { value: '333333' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(onBack).toHaveBeenCalledWith('O tempo para confirmar acabou. Comece de novo.')
  })
})

describe('confirmação de identidade com 2FA', () => {
  const mfaError = (resolver = resolverWith(['totp'])) => coded('auth/multi-factor-auth-required', { resolver })

  it('sem 2FA, a senha basta', async () => {
    await reauthenticate(user, 'senha')
    expect(firebaseAuth.reauthenticateWithCredential).toHaveBeenCalledWith(user, { email: 'ana@exemplo.com', password: 'senha' })
  })

  it('com 2FA, pede o código e conclui com ele', async () => {
    const resolver = resolverWith(['totp'])
    vi.mocked(firebaseAuth.reauthenticateWithCredential).mockRejectedValueOnce(mfaError(resolver)).mockRejectedValueOnce(mfaError(resolver))
    await expect(reauthenticate(user, 'senha')).rejects.toMatchObject({ code: 'findash/totp-required' })
    await reauthenticate(user, 'senha', '654321')
    expect(resolver.resolveSignIn).toHaveBeenCalledWith({ kind: 'sign-in', uid: 'h0', code: '654321' })
  })

  it('outros erros passam direto (senha errada continua sendo senha errada)', async () => {
    vi.mocked(firebaseAuth.reauthenticateWithCredential).mockRejectedValueOnce(coded('auth/wrong-password'))
    await expect(reauthenticate(user, 'x', '123456')).rejects.toMatchObject({ code: 'auth/wrong-password' })
  })
})

describe('ativar e desativar (Configurações)', () => {
  it('ativa: confirma a senha, mostra a chave e o link, e confirma com o primeiro código', async () => {
    render(<SecurityCard />)
    fireEvent.click(screen.getByRole('button', { name: 'Ativar verificação em duas etapas' }))
    const dialog = screen.getByRole('dialog', { hidden: true })
    expect(dialog).toHaveAttribute('open')
    fireEvent.change(screen.getByLabelText('Sua senha'), { target: { value: 'minha-senha' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Continuar' })) })

    expect(firebaseAuth.reauthenticateWithCredential).toHaveBeenCalled()
    expect(screen.getByLabelText('Chave secreta')).toHaveTextContent('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')
    expect(screen.getByRole('link', { name: 'Abrir no aplicativo autenticador' })).toHaveAttribute('href', 'otpauth://totp/FinDash:ana@exemplo.com?secret=X')
    expect(fake.secret.generateQrCodeUrl).toHaveBeenCalledWith('ana@exemplo.com', 'FinDash')

    fireEvent.change(screen.getByLabelText('Código do aplicativo autenticador'), { target: { value: '123456' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar' })) })
    expect(fake.mf.enroll).toHaveBeenCalledWith({ kind: 'enroll', secret: fake.secret, code: '123456' }, 'Aplicativo autenticador')
    expect(screen.getByRole('status')).toHaveTextContent('Verificação em duas etapas ativada')
    expect(screen.getByText(/Ativada desde 16\/12\/2026/)).toBeInTheDocument()
    expect(dialog).not.toHaveAttribute('open')
  })

  it('código errado na ativação mostra o erro e deixa tentar de novo', async () => {
    fake.mf.enroll.mockRejectedValueOnce(coded('auth/invalid-verification-code'))
    render(<SecurityCard />)
    fireEvent.click(screen.getByRole('button', { name: 'Ativar verificação em duas etapas' }))
    fireEvent.change(screen.getByLabelText('Sua senha'), { target: { value: 's' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Continuar' })) })
    fireEvent.change(screen.getByLabelText('Código do aplicativo autenticador'), { target: { value: '000000' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('Código incorreto')
    expect(screen.getByLabelText('Chave secreta')).toBeInTheDocument()
  })

  it('e-mail não confirmado: explica em vez de oferecer a ativação', () => {
    auth.value = { user, needsEmailVerification: true }
    render(<SecurityCard />)
    expect(screen.queryByRole('button', { name: /Ativar/ })).toBeNull()
    expect(screen.getByText(/Confirme seu e-mail para poder ativar/)).toBeInTheDocument()
  })

  it('desativa com senha e código', async () => {
    fake.mf.enrolledFactors = [{ uid: 'f-totp', factorId: 'totp', enrollmentTime: 'Wed, 16 Dec 2026 12:00:00 GMT' }]
    const resolver = resolverWith(['totp'])
    vi.mocked(firebaseAuth.reauthenticateWithCredential).mockRejectedValueOnce(coded('auth/multi-factor-auth-required', { resolver }))
    render(<SecurityCard />)
    fireEvent.click(screen.getByRole('button', { name: 'Desativar' }))
    fireEvent.change(screen.getByLabelText('Sua senha'), { target: { value: 's' } })
    fireEvent.change(screen.getByLabelText('Código do aplicativo autenticador'), { target: { value: '987654' } })
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Desativar' }).at(-1)!) })
    expect(resolver.resolveSignIn).toHaveBeenCalledWith({ kind: 'sign-in', uid: 'h0', code: '987654' })
    expect(fake.mf.unenroll).toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Verificação em duas etapas desativada.')
    expect(screen.getByRole('button', { name: 'Ativar verificação em duas etapas' })).toBeInTheDocument()
  })

  it('sessão encerrada pelo Firebase depois de desativar: avisa para entrar de novo', async () => {
    fake.mf.enrolledFactors = [{ uid: 'f-totp', factorId: 'totp', enrollmentTime: 'Wed, 16 Dec 2026 12:00:00 GMT' }]
    fake.mf.unenroll.mockRejectedValueOnce(coded('auth/user-token-expired'))
    await expect(mfa.disableTotp(user)).resolves.toBe('signed-out')
  })
})
