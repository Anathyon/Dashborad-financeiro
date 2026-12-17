import { z } from 'zod'

export type AuthMode = 'login' | 'signup'
export interface AuthForm { name?: string; email: string; password: string; terms?: boolean }

export const PASSWORD_RULE = 'Use ao menos 8 caracteres, com letras e números'
export const TERMS_RULE = 'Para criar a conta, aceite os Termos de uso e a Política de privacidade'

/** No cadastro a senha precisa ser forte; no login qualquer senha é aceita (a conta pode ser antiga). */
export const authSchema = (mode: AuthMode) => z.object({
  name: z.string().trim().max(60, 'Use no máximo 60 caracteres').optional(),
  email: z.email('E-mail inválido'),
  password: mode === 'signup'
    ? z.string().min(8, PASSWORD_RULE).regex(/\d/, PASSWORD_RULE).regex(/[a-zA-Z]/, PASSWORD_RULE)
    : z.string().min(1, 'Informe a senha'),
  terms: mode === 'signup' ? z.boolean().optional().refine((v) => v === true, TERMS_RULE) : z.boolean().optional(),
})
