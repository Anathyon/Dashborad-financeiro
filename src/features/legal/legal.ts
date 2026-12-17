import { LEGAL_VERSION } from './legalVersion'

export { LEGAL_VERSION }

/**
 * ATENÇÃO: os textos dos Termos e da Política são um MODELO para revisão por advogado(a) antes de publicar. Os dados do responsável
 * vêm das variáveis de ambiente abaixo; sem elas, a página mostra "[preencher: …]" de propósito.
 */
const env = (key: string, placeholder: string) => {
  const value = String((import.meta.env as Record<string, unknown>)[key] ?? '').trim()
  return value || `[preencher: ${placeholder}]`
}

export const LEGAL_INFO = {
  /** nome ou razão social de quem oferece o FinDash (controlador dos dados) */
  controller: env('VITE_LEGAL_CONTROLLER', 'nome ou razão social do responsável'),
  /** CPF ou CNPJ */
  document: env('VITE_LEGAL_DOCUMENT', 'CPF ou CNPJ'),
  /** e-mail do encarregado (DPO) / canal de privacidade */
  contact: env('VITE_LEGAL_CONTACT_EMAIL', 'e-mail de contato para privacidade'),
}

export const legalVersionLabel = () => LEGAL_VERSION.split('-').reverse().join('/')
