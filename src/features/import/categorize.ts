import type { ImportRule, Transaction, TransactionType } from '@/db'
import { normalizeText } from '@/lib/text'

/** Texto comparável: sem acentos, minúsculas, só letras e números separados por um espaço. */
export const comparable = (s: string) => normalizeText(s).replace(/[^a-z0-9]+/g, ' ').trim()

/** Palavras que os bancos acrescentam à descrição e que não dizem nada sobre o gasto. */
const NOISE = new Set([
  'compra', 'compras', 'cartao', 'debito', 'credito', 'pix', 'enviado', 'enviada', 'recebido', 'recebida', 'transferencia',
  'pagamento', 'pag', 'pagto', 'pgto', 'deb', 'aut', 'automatico', 'ted', 'doc', 'tef', 'elo', 'visa', 'master', 'mastercard',
  'mc', 'no', 'na', 'de', 'do', 'da', 'em', 'para', 'pelo', 'pela', 'via', 'int', 'nac', 'parc', 'parcela', 'br', 'bra',
])

/**
 * Chave de uma descrição para reconhecer o mesmo estabelecimento em extratos diferentes: sem números (datas,
 * códigos de autorização, parcelas), sem as palavras de praxe do banco e sem letras soltas.
 * "COMPRA CARTAO DEB MC 12/12 PADARIA SAO JOSE" e "Padaria São José 0412" → "padaria sao jose".
 */
export function descriptionKey(description: string): string {
  const words = comparable(description).replace(/[0-9]+/g, ' ').split(' ').filter((w) => w.length > 1)
  const meaningful = words.filter((w) => !NOISE.has(w))
  return (meaningful.length > 0 ? meaningful : words).join(' ')
}

/**
 * Dicionário de palavras comuns nos extratos brasileiros. Procura a palavra inteira (com espaços em volta),
 * então "bar" não acha "barbearia". Quando mais de uma combina, ganha a mais longa ("amazon prime" > "amazon").
 */
const KEYWORDS: Record<TransactionType, Record<string, readonly string[]>> = {
  expense: {
    Alimentação: [
      'ifood', 'rappi', 'ze delivery', 'aiqfome', 'mercado', 'supermercado', 'supermercados', 'hipermercado', 'atacadao', 'assai',
      'carrefour', 'pao de acucar', 'extra', 'hortifruti', 'hortifrutti', 'sacolao', 'padaria', 'panificadora', 'acougue',
      'restaurante', 'lanchonete', 'pizzaria', 'pizza', 'burger', 'mcdonalds', 'mc donalds', 'burger king', 'subway', 'habibs',
      'outback', 'starbucks', 'cafe', 'cafeteria', 'sushi', 'emporio', 'confeitaria', 'sorveteria', 'dia supermercado',
      'sams club', 'makro', 'oba hortifruti', 'zaffari', 'guanabara', 'mundial', 'prezunic', 'bistek', 'savegnago',
    ],
    Transporte: [
      'uber', '99app', '99 app', '99 pop', '99pop', '99 taxi', '99taxi', 'cabify', 'taxi', 'posto', 'combustivel', 'gasolina',
      'etanol', 'shell', 'ipiranga', 'petrobras', 'br mania', 'estacionamento', 'estapar', 'zona azul', 'sem parar', 'conectcar',
      'veloe', 'taggy', 'pedagio', 'metro', 'cptm', 'bilhete unico', 'sptrans', 'onibus', 'buser', 'clickbus', 'latam',
      'gol linhas', 'azul linhas', 'localiza', 'movida', 'unidas', 'detran', 'ipva', 'licenciamento', 'oficina', 'auto pecas',
      'autopecas', 'borracharia', 'lava rapido',
    ],
    Saúde: [
      'farmacia', 'farmacias', 'drogaria', 'drogarias', 'droga raia', 'drogasil', 'raia', 'pague menos', 'panvel', 'pacheco',
      'ultrafarma', 'drogao', 'hospital', 'clinica', 'laboratorio', 'consulta', 'medico', 'odonto', 'odontologia', 'dentista',
      'unimed', 'amil', 'bradesco saude', 'sulamerica', 'hapvida', 'notredame', 'psicologo', 'psicologa', 'fisioterapia',
      'academia', 'smart fit', 'smartfit', 'bluefit', 'gympass', 'wellhub', 'totalpass',
    ],
    Educação: [
      'escola', 'colegio', 'faculdade', 'universidade', 'curso', 'cursos', 'udemy', 'alura', 'coursera', 'livraria', 'livros',
      'wizard', 'ccaa', 'fisk', 'kumon', 'cultura inglesa', 'duolingo', 'estacio', 'anhanguera', 'unopar', 'kroton', 'papelaria',
    ],
    Lazer: [
      'cinema', 'cinemark', 'cinepolis', 'ingresso', 'ingressos', 'ingresso com', 'sympla', 'eventim', 'ticket360', 'teatro',
      'show', 'parque', 'hotel', 'hoteis', 'pousada', 'booking', 'airbnb', 'decolar', 'hurb', 'cvc', 'steam', 'playstation',
      'xbox', 'nintendo', 'boliche', 'museu',
    ],
    Assinaturas: [
      'netflix', 'spotify', 'amazon prime', 'prime video', 'amazonprime', 'disney', 'disney plus', 'hbo', 'hbo max', 'max com',
      'globoplay', 'deezer', 'youtube premium', 'youtube', 'google one', 'google storage', 'apple com bill', 'apple com', 'icloud',
      'paramount', 'star plus', 'crunchyroll', 'chatgpt', 'openai', 'microsoft', 'office', 'adobe', 'canva', 'dropbox',
      'tidal', 'twitch', 'patreon', 'mubi', 'telecine', 'premiere', 'kindle unlimited', 'audible',
    ],
    Moradia: [
      'aluguel', 'condominio', 'iptu', 'energia', 'enel', 'cemig', 'light', 'copel', 'celesc', 'coelba', 'cpfl', 'neoenergia',
      'equatorial', 'energisa', 'eletropaulo', 'sabesp', 'copasa', 'cedae', 'sanepar', 'embasa', 'compesa', 'caesb', 'cagece',
      // "internet" fica de fora: vários bancos escrevem "COMPRA INTERNET" em qualquer compra online
      'saneago', 'agua', 'esgoto', 'comgas', 'ultragaz', 'liquigas', 'supergasbras', 'telefone', 'claro', 'vivo',
      'tim', 'oi fibra', 'oi movel', 'net servicos', 'sky', 'quinto andar', 'quintoandar', 'imobiliaria', 'leroy merlin',
      'telhanorte', 'tok stok', 'diarista',
    ],
    Compras: [
      'amazon', 'amazon marketplace', 'mercado livre', 'mercadolivre', 'shopee', 'aliexpress', 'shein', 'temu', 'magalu',
      'magazine luiza', 'americanas', 'casas bahia', 'ponto frio', 'submarino', 'renner', 'riachuelo', 'cea', 'zara', 'centauro',
      'netshoes', 'kabum', 'fast shop', 'dafiti', 'decathlon', 'nike', 'adidas', 'havan', 'marisa', 'pernambucanas', 'leader',
      'shopping', 'loja', 'lojas',
    ],
    Dívidas: ['juros', 'emprestimo', 'financiamento', 'consignado', 'encargos', 'rotativo', 'cheque especial'],
    // categoria vazia = "não sugerir nada": o Mercado Pago é meio de pagamento, não mercado (e "mercado" sozinho é Alimentação)
    '': ['mercado pago'],
  },
  income: {
    Salário: ['salario', 'salarios', 'folha', 'folha de pagamento', 'remuneracao', 'adiantamento salarial', 'ferias', 'ordenado', 'pro labore', 'prolabore'],
    Investimentos: [
      'rendimento', 'rendimentos', 'rend pago', 'dividendo', 'dividendos', 'jcp', 'juros sobre capital', 'resgate', 'cdb', 'lci',
      'lca', 'tesouro', 'tesouro direto',
    ],
  },
}

/** Palavras do dicionário já no formato comparável, da mais longa para a mais curta. */
const DICTIONARY: Record<TransactionType, { word: string; category: string }[]> = {
  expense: flatten(KEYWORDS.expense),
  income: flatten(KEYWORDS.income),
}

function flatten(map: Record<string, readonly string[]>) {
  return Object.entries(map)
    .flatMap(([category, words]) => words.map((w) => ({ word: ` ${comparable(w)} `, category })))
    .sort((a, b) => b.word.length - a.word.length)
}

/** Categoria do dicionário para uma descrição, ou undefined. */
export function keywordCategory(description: string, type: TransactionType): string | undefined {
  const text = ` ${comparable(description)} `
  return DICTIONARY[type].find((k) => text.includes(k.word))?.category || undefined
}

/** Regra do usuário que combina com a descrição (a de trecho mais longo, a mais específica). */
export function ruleCategory(description: string, type: TransactionType, rules: readonly ImportRule[]): string | undefined {
  const text = comparable(description)
  let best: ImportRule | undefined
  for (const r of rules) {
    if (r.type !== type) continue
    const pattern = comparable(r.pattern)
    if (pattern && text.includes(pattern) && (!best || pattern.length > comparable(best.pattern).length)) best = r
  }
  return best?.category
}

/** Categorias já usadas para cada estabelecimento: "padaria sao jose" → "Alimentação". */
export type History = Map<string, string>

/**
 * Aprende com os lançamentos existentes: para cada tipo + chave de descrição, a categoria mais usada (empate: a
 * do lançamento mais recente). "Outros" não ensina nada e fica de fora (senão viraria a sugestão eterna).
 */
export function buildHistory(transactions: readonly Pick<Transaction, 'type' | 'description' | 'category' | 'date'>[]): History {
  const tally = new Map<string, Map<string, { count: number; last: string }>>()
  for (const t of transactions) {
    if (t.category === 'Outros') continue
    const key = descriptionKey(t.description)
    if (!key) continue
    const id = `${t.type}|${key}`
    const byCategory = tally.get(id) ?? new Map<string, { count: number; last: string }>()
    const entry = byCategory.get(t.category) ?? { count: 0, last: '' }
    byCategory.set(t.category, { count: entry.count + 1, last: t.date > entry.last ? t.date : entry.last })
    tally.set(id, byCategory)
  }
  const history: History = new Map()
  for (const [id, byCategory] of tally) {
    const [best] = [...byCategory.entries()].sort(([, a], [, b]) => b.count - a.count || b.last.localeCompare(a.last))
    if (best) history.set(id, best[0])
  }
  return history
}

export type CategorySource = 'file' | 'rule' | 'history' | 'keyword' | 'default'

export const CATEGORY_SOURCE_LABELS: Record<CategorySource, string> = {
  file: 'do arquivo',
  rule: 'pela sua regra',
  history: 'como da última vez',
  keyword: 'sugestão automática',
  default: 'sem sugestão',
}

/**
 * Categoria sugerida para uma linha do extrato. Ordem: a categoria que o próprio arquivo traz, as regras do
 * usuário, o que ele já usou para esse estabelecimento e, por fim, o dicionário. Sem nada, "Outros".
 */
export function suggestCategory(
  row: { description: string; category?: string },
  type: TransactionType,
  ctx: { rules: readonly ImportRule[]; history: History; valid: (category: string) => boolean },
): { category: string; source: CategorySource } {
  if (row.category && ctx.valid(row.category)) return { category: row.category, source: 'file' }
  const rule = ruleCategory(row.description, type, ctx.rules)
  if (rule) return { category: rule, source: 'rule' }
  const learned = ctx.history.get(`${type}|${descriptionKey(row.description)}`)
  if (learned) return { category: learned, source: 'history' }
  const keyword = keywordCategory(row.description, type)
  if (keyword) return { category: keyword, source: 'keyword' }
  return { category: 'Outros', source: 'default' }
}

/**
 * Pagamento da fatura do cartão: no extrato da conta é uma saída e no do cartão uma entrada, mas não é despesa
 * nem receita (é uma transferência). Importado como lançamento, o gasto contaria duas vezes.
 */
export const looksLikeCardPayment = (description: string) =>
  /\b(pagamento|pagto|pgto|pag)( de| da| do)? (fatura|cartao)\b|\bpagamento recebido\b|\bfatura (do |de )?cartao\b|\bpag fat\b/.test(comparable(description))
