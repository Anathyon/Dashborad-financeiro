import type { Stamped } from '@/lib/docs'
import type { Currency } from '@/lib/money'

export type TransactionType = 'income' | 'expense'

export interface Transaction extends Stamped {
  id: string
  type: TransactionType
  description: string
  amount: number
  category: string
  /** ISO yyyy-MM-dd */
  date: string
  /** conta em que o lançamento aconteceu; sem ela o lançamento só entra nos totais do período, não em saldos */
  accountId?: string
  /** etiquetas livres ("viagem", "reembolsável"), em minúsculas e sem espaços */
  tags?: string[]
  /** recorrência que gerou o lançamento (ela pode já ter sido apagada) */
  recurringId?: string
  /** parcela de uma compra parcelada: todas as parcelas da mesma compra têm o mesmo `group` */
  installment?: Installment
}

export interface Installment {
  group: string
  /** número desta parcela (1 a total) */
  index: number
  total: number
}

export type Frequency = 'weekly' | 'monthly' | 'yearly'

export const FREQUENCY_LABELS: Record<Frequency, string> = { weekly: 'Toda semana', monthly: 'Todo mês', yearly: 'Todo ano' }

/** Lançamento que se repete (salário, aluguel, assinatura): o app cria cada ocorrência na data. */
export interface Recurring extends Stamped {
  id: string
  type: TransactionType
  description: string
  amount: number
  category: string
  accountId?: string
  tags?: string[]
  frequency: Frequency
  /** data da primeira ocorrência; no mensal e no anual define também o dia */
  startDate: string
  /** última data possível (inclusive); sem ela repete para sempre */
  endDate?: string
  /** pausada: não cria novas ocorrências */
  paused?: boolean
  /** as ocorrências até esta data já foram criadas; o que o usuário apagou depois não volta */
  generatedThrough?: string
}

/** Categoria criada pelo usuário (as padrão ficam em features/transactions/categories.ts). */
export interface Category extends Stamped {
  id: string
  name: string
  kind: TransactionType
  /** arquivada: some da escolha em novos lançamentos, mas os antigos continuam com o nome */
  archived?: boolean
}

/**
 * Regra de categorização da importação de extratos: lançamento cuja descrição contém `pattern` recebe `category`.
 * Vale só para o tipo da regra (a categoria "Transporte" não faz sentido numa receita do Uber).
 */
export interface ImportRule extends Stamped {
  id: string
  /** trecho procurado na descrição (sem diferenciar maiúsculas nem acentos), ex.: "uber" */
  pattern: string
  category: string
  type: TransactionType
}

export type AccountKind = 'checking' | 'savings' | 'cash' | 'credit-card' | 'other'

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  cash: 'Dinheiro',
  'credit-card': 'Cartão de crédito',
  other: 'Outra',
}

export interface Account extends Stamped {
  id: string
  name: string
  kind: AccountKind
  currency: Currency
  /** saldo na abertura no app; negativo = dívida ou cheque especial */
  initialBalance: number
  /** cartão de crédito: dia em que a fatura fecha e dia do vencimento (1–31) */
  closingDay?: number
  dueDay?: number
  creditLimit?: number
  /** arquivada: some dos formulários e dos totais, mas o histórico continua */
  archived?: boolean
}

/** Movimento entre duas contas do próprio usuário (inclusive o pagamento da fatura do cartão): não é receita nem despesa. */
export interface Transfer extends Stamped {
  id: string
  fromAccountId: string
  toAccountId: string
  amount: number
  /** quanto chegou no destino quando as moedas das contas são diferentes */
  toAmount?: number
  date: string
  description?: string
}

/** Limite mensal de gastos de uma categoria; vale para todos os meses. */
export interface Budget extends Stamped {
  id: string
  category: string
  /** em reais */
  limit: number
}

/** Meta de patrimônio: quanto juntar e até quando. */
export interface Goal extends Stamped {
  id: string
  name: string
  targetAmount: number
  /** prazo (ISO); sem ele a meta não calcula o aporte mensal */
  targetDate?: string
  /** quanto já foi guardado, informado à mão (ignorado quando a meta está ligada a uma conta) */
  savedAmount?: number
  /** conta cujo saldo é o progresso da meta (ex.: a poupança da reserva de emergência) */
  accountId?: string
  /** retorno anual esperado, em %, para calcular o aporte necessário; sem ele, 0 */
  annualReturnPct?: number
}

export type AssetClass = 'stock' | 'fii' | 'fixed-income' | 'crypto' | 'foreign' | 'other'

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  stock: 'Ação',
  fii: 'FII',
  'fixed-income': 'Renda fixa',
  crypto: 'Cripto',
  foreign: 'Exterior (US$)',
  other: 'Outro',
}

/** Classes que têm cotação de mercado automática (as demais usam o preço informado, a estimativa ou o custo). */
export const QUOTABLE_CLASSES: ReadonlySet<AssetClass> = new Set(['stock', 'fii', 'crypto'])

/** Ativos no exterior têm preço em dólar; os demais, em reais. */
export const assetCurrency = (assetClass: AssetClass): 'BRL' | 'USD' => (assetClass === 'foreign' ? 'USD' : 'BRL')

export type OperationKind = 'buy' | 'sell'

/** Como a renda fixa rende: taxa prefixada, % do CDI, IPCA + taxa ou % da Selic. */
export type Indexer = 'pre' | 'cdi' | 'ipca' | 'selic'

export const INDEXER_LABELS: Record<Indexer, string> = {
  pre: 'Prefixado',
  cdi: '% do CDI',
  ipca: 'IPCA +',
  selic: '% da Selic',
}

/**
 * Uma operação na carteira: compra (padrão, inclusive nos documentos antigos, que não têm `kind`) ou venda.
 * Os nomes `averagePrice` e `purchaseDate` vêm da versão que só tinha compras: são o preço por unidade e a data da operação.
 */
export interface Investment extends Stamped {
  id: string
  ticker: string
  assetClass: AssetClass
  quantity: number
  /** preço por unidade, na moeda do ativo (US$ para o exterior) */
  averagePrice: number
  /** data da operação */
  purchaseDate: string
  kind?: OperationKind
  /** corretagem e taxas, na moeda do ativo: somam ao custo da compra e saem do valor da venda */
  fees?: number
  /** exterior: reais por dólar na data da operação (o custo em reais usa a cotação do dia, como pede a Receita) */
  fxRate?: number
  /** renda fixa */
  indexer?: Indexer
  /** prefixado: % ao ano; CDI e Selic: % do índice (ex.: 110); IPCA: a taxa somada ao IPCA, % ao ano */
  rate?: number
  maturityDate?: string
  /** isento de IR (LCI, LCA, CRI, CRA, debêntures incentivadas) */
  taxExempt?: boolean
}

export type DividendKind = 'dividend' | 'jcp' | 'income' | 'interest' | 'other'

export const DIVIDEND_KIND_LABELS: Record<DividendKind, string> = {
  dividend: 'Dividendo',
  jcp: 'JCP',
  income: 'Rendimento de FII',
  interest: 'Juros ou cupom',
  other: 'Outro',
}

/** Provento recebido: o valor que caiu na conta (líquido) e, quando houver, o IR retido na fonte. */
export interface Dividend extends Stamped {
  id: string
  ticker: string
  kind: DividendKind
  amount: number
  date: string
  withheld?: number
}

/** Ativo acompanhado no Mercado (id: o código, ex.: PETR4), com um preço-alvo opcional para o alerta. */
export interface WatchItem extends Stamped {
  id: string
  /** preço-alvo: avisa quando a cotação chega a ele */
  target?: number
  /** sentido do alvo, decidido pela cotação de quando ele foi definido: subir até ele ou cair até ele */
  direction?: 'above' | 'below'
}

/** Preço informado à mão para um ativo sem cotação automática (id: `priceId(assetKey)`). */
export interface ManualPrice extends Stamped {
  id: string
  /** por unidade, na moeda do ativo */
  price: number
  date: string
}

/** Fotografia mensal da carteira (id: yyyy-MM), gravada quando a página de investimentos é aberta. */
export interface PortfolioSnapshot extends Stamped {
  id: string
  /** custo das posições abertas, em reais */
  cost: number
  /** valor de mercado (ou a melhor estimativa), em reais */
  value: number
  /** dia em que foi gravada */
  date: string
}

/** Identifica um ativo: o mesmo código em classes diferentes são ativos diferentes. */
export const assetKey = (assetClass: AssetClass, ticker: string) => `${assetClass}:${ticker.trim().toUpperCase()}`

/** Id do documento de preço manual: o código pode ter "/" (ex.: "LCA 12/2027"), que o Firestore não aceita em ids. */
export const priceId = (key: string) => encodeURIComponent(key)
