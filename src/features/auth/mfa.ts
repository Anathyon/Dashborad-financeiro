import {
  getMultiFactorResolver, multiFactor, TotpMultiFactorGenerator,
  type MultiFactorError, type MultiFactorInfo, type MultiFactorResolver, type TotpSecret, type User,
} from 'firebase/auth'
import { useSyncExternalStore } from 'react'
import { auth } from '@/lib/firebase'

/**
 * Verificação em duas etapas com aplicativo autenticador (TOTP: Google Authenticator, Microsoft Authenticator, 1Password…).
 *
 * Exige o Firebase Authentication com Identity Platform e o TOTP habilitado no projeto (ver README).
 * VITE_ENABLE_TOTP=true mostra a ativação nas Configurações. O pedido do código no login e na confirmação de identidade
 * funciona sempre: quem ativou não pode ficar preso fora da conta se a variável for desligada depois.
 */
export const TOTP_ENABLED = import.meta.env.VITE_ENABLE_TOTP === 'true'

const TOTP = 'totp'
/** nome do fator que aparece no console do Firebase */
const FACTOR_NAME = 'Aplicativo autenticador'
const ISSUER = 'FinDash'

const coded = (code: string) => Object.assign(new Error(code), { code })
const codeOf = (e: unknown) => (e as { code?: string } | null)?.code ?? ''

/** Só dígitos, no máximo 6 (aceita o código colado com espaço, como "123 456"). */
export const cleanCode = (raw: string) => raw.replace(/\D/g, '').slice(0, 6)
export const isValidCode = (code: string) => /^\d{6}$/.test(code)

/** Chave em grupos de 4 para ler e digitar no celular sem se perder. */
export const formatSecretKey = (key: string) => key.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 ')

/** O fator TOTP da conta, se houver. */
export const totpFactor = (user: User): MultiFactorInfo | null =>
  multiFactor(user).enrolledFactors.find((f) => f.factorId === TOTP) ?? null

// O SDK atualiza a lista de fatores do usuário no lugar: quem mostra o estado é avisado depois de ativar ou desativar.
const listeners = new Set<() => void>()
const notify = () => { for (const listener of listeners) listener() }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

/** Desde quando a conta usa o aplicativo autenticador (data ISO do Firebase), ou null se não usa. */
export function useTotpEnrolledSince(user: User | null): string | null {
  return useSyncExternalStore(subscribe, () => (user ? (totpFactor(user)?.enrollmentTime ?? null) : null))
}

/**
 * Login ou confirmação de identidade que parou na segunda etapa: devolve o resolvedor para pedir o código.
 * null quando o erro é outro. Conta com um segundo fator que não é TOTP (ex.: SMS) gera `findash/mfa-unsupported`.
 */
export function totpChallenge(error: unknown): MultiFactorResolver | null {
  if (codeOf(error) !== 'auth/multi-factor-auth-required') return null
  const resolver = getMultiFactorResolver(auth, error as MultiFactorError)
  if (!resolver.hints.some((h) => h.factorId === TOTP)) throw coded('findash/mfa-unsupported')
  return resolver
}

/** Conclui a segunda etapa com o código do aplicativo. */
export async function resolveTotp(resolver: MultiFactorResolver, code: string) {
  const hint = resolver.hints.find((h) => h.factorId === TOTP)
  if (!hint) throw coded('findash/mfa-unsupported')
  await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code))
}

export interface TotpSetup {
  secret: TotpSecret
  /** chave para digitar no aplicativo */
  key: string
  /** link otpauth:// que abre o aplicativo autenticador no celular já com a conta preenchida */
  uri: string
}

/** Primeiro passo da ativação: gera a chave secreta (a conta precisa ter o e-mail confirmado e login recente). */
export async function startTotpSetup(user: User): Promise<TotpSetup> {
  const session = await multiFactor(user).getSession()
  const secret = await TotpMultiFactorGenerator.generateSecret(session)
  return { secret, key: secret.secretKey, uri: secret.generateQrCodeUrl(user.email ?? 'conta', ISSUER) }
}

/** Segundo passo: confirma com o primeiro código gerado pelo aplicativo. */
export async function finishTotpSetup(user: User, setup: TotpSetup, code: string) {
  await multiFactor(user).enroll(TotpMultiFactorGenerator.assertionForEnrollment(setup.secret, code), FACTOR_NAME)
  notify()
}

/**
 * Desativa o TOTP. O Firebase pode encerrar a sessão logo depois (o login atual usou o fator removido):
 * nesse caso devolve 'signed-out' e a pessoa entra de novo só com a senha.
 */
export async function disableTotp(user: User): Promise<'ok' | 'signed-out'> {
  const factor = totpFactor(user)
  if (!factor) return 'ok'
  try {
    await multiFactor(user).unenroll(factor)
    return 'ok'
  } catch (e) {
    if (codeOf(e) === 'auth/user-token-expired') return 'signed-out'
    throw e
  } finally {
    notify()
  }
}

/** Mensagens dos erros da verificação em duas etapas (login, ativação e confirmação de identidade). */
export const MFA_ERRORS: Record<string, string> = {
  'auth/invalid-verification-code': 'Código incorreto. Confira se o relógio do celular está certo e use o código atual.',
  'auth/missing-verification-code': 'Informe o código de 6 dígitos.',
  'auth/invalid-multi-factor-session': 'O tempo para confirmar acabou. Comece de novo.',
  'auth/code-expired': 'O código expirou. Use o código atual do aplicativo.',
  'auth/unverified-email': 'Confirme seu e-mail antes de ativar a verificação em duas etapas.',
  'auth/requires-recent-login': 'Por segurança, confirme sua identidade de novo.',
  'auth/operation-not-allowed': 'A verificação em duas etapas não está habilitada neste projeto.',
  'auth/admin-restricted-operation': 'A verificação em duas etapas não está habilitada neste projeto.',
  'auth/maximum-second-factor-count-exceeded': 'Esta conta já tem o número máximo de verificações cadastradas.',
  'auth/second-factor-already-in-use': 'Este aplicativo já está cadastrado nesta conta.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.',
  'auth/network-request-failed': 'Sem conexão. Verifique sua internet e tente novamente.',
  'findash/mfa-unsupported': 'Sua conta usa um tipo de verificação em duas etapas que este app não aceita.',
  'findash/totp-required': 'Informe o código do aplicativo autenticador.',
}

export const mfaMessage = (e: unknown, fallback = 'Não foi possível concluir. Tente novamente.') => MFA_ERRORS[codeOf(e)] ?? fallback
