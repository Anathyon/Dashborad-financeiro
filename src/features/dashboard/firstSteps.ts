/**
 * "Primeiros passos" do painel: quatro coisas que deixam o FinDash útil de verdade. Cada passo se marca sozinho a
 * partir dos dados; a pessoa pode ocultar o cartão (por usuário, neste aparelho).
 */
export type StepKey = 'transactions' | 'accounts' | 'planning' | 'investing'

export interface Step {
  key: StepKey
  todo: string
  done: string
  detail: string
  action: { label: string; to: string }
}

export const STEPS: readonly Step[] = [
  { key: 'transactions', todo: 'Comece registrando sua primeira transação', done: 'Primeira transação registrada', detail: 'Receitas e despesas viram gráficos e totais do mês.', action: { label: 'Adicionar transação', to: '/transacoes' } },
  { key: 'accounts', todo: 'Cadastre suas contas e cartões', done: 'Contas cadastradas', detail: 'O saldo de cada conta fica sempre em dia.', action: { label: 'Cadastrar conta', to: '/contas' } },
  { key: 'planning', todo: 'Crie um orçamento ou uma meta', done: 'Planejamento iniciado', detail: 'Limites por categoria e objetivos com prazo.', action: { label: 'Criar orçamento ou meta', to: '/planejamento' } },
  { key: 'investing', todo: 'Acompanhe seus investimentos', done: 'Investimentos em acompanhamento', detail: 'Registre a carteira ou favorite ativos no Mercado.', action: { label: 'Explorar o mercado', to: '/mercado' } },
]

export type StepState = Record<StepKey, boolean>

export const doneCount = (state: StepState) => STEPS.filter((s) => state[s.key]).length

const key = (uid: string) => `findash:onboarding:hidden:${uid}`

export function isHidden(uid: string): boolean {
  try { return localStorage.getItem(key(uid)) === '1' } catch { return false }
}

export function hide(uid: string) {
  try { localStorage.setItem(key(uid), '1') } catch { /* sem armazenamento: some só até recarregar */ }
}
