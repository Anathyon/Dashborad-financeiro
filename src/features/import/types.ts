/** Uma linha lida do extrato, antes de virar lançamento. */
export interface ImportRow {
  /** ISO yyyy-MM-dd */
  date: string
  description: string
  /** com sinal, como está no arquivo: negativo = saída (despesa), positivo = entrada (receita) */
  amount: number
  /** identificador do lançamento no banco (OFX FITID), quando existe */
  fitId?: string
  /** categoria e tags que o próprio arquivo traz (a planilha exportada pelo app tem as duas) */
  category?: string
  tags?: string[]
}

export interface ParsedStatement {
  format: 'ofx' | 'csv'
  rows: ImportRow[]
  /** linhas com data ou valor que não deu para ler */
  skipped: number
  /** moeda declarada no arquivo (OFX CURDEF) */
  currency?: string
  /**
   * O arquivo diz o que é entrada e o que é saída (coluna de tipo ou colunas separadas de crédito e débito):
   * aí não faz sentido inverter os sinais.
   */
  signKnown: boolean
}

export type ParseResult = ({ ok: true } & ParsedStatement) | { ok: false; error: string }
