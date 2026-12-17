import { cleanDescription, parseAmount, parseStatementDate } from './amounts'
import type { ImportRow, ParsedStatement } from './types'

/** Conteúdo de uma tag folha. No OFX 1.x (SGML) as folhas não fecham: o valor vai até o próximo "<" ou o fim da linha. */
function tag(block: string, name: string): string | undefined {
  const m = new RegExp(`<${name}>([^<\\r\\n]*)`, 'i').exec(block)
  const v = m?.[1]?.trim()
  return v ? v : undefined
}

/** Desfaz as entidades que o OFX 2.x (XML) usa. */
const unescapeXml = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** O texto parece um OFX? (cabeçalho OFXHEADER, declaração <?OFX ou a tag <OFX>) */
export const looksLikeOfx = (text: string) => /OFXHEADER|<\?OFX|<OFX>/i.test(text.slice(0, 4000))

/** Extrato OFX/QFX (1.x SGML ou 2.x XML), de conta corrente ou de cartão de crédito. */
export function parseOfx(text: string): ParsedStatement {
  // cada lançamento é um <STMTTRN>; alguns bancos não fecham a tag, então o bloco vai até o próximo <STMTTRN> ou </BANKTRANLIST>
  const blocks = text.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0] ?? b)
  const rows: ImportRow[] = []
  let skipped = 0
  for (const block of blocks) {
    const date = parseStatementDate(tag(block, 'DTPOSTED') ?? '')
    // no OFX não há separador de milhar: o único separador é o decimal (ponto ou, em alguns bancos, vírgula)
    const rawAmount = tag(block, 'TRNAMT') ?? ''
    const amount = parseAmount(rawAmount, rawAmount.includes(',') ? ',' : '.')
    if (!date || amount === null || amount === 0) { skipped++; continue }
    const memo = tag(block, 'MEMO')
    const name = tag(block, 'NAME')
    // MEMO costuma ser o mais completo; quando NAME diz outra coisa, os dois juntos ajudam a reconhecer o lançamento
    const label = memo && name && !memo.toLowerCase().includes(name.toLowerCase()) ? `${name} ${memo}` : (memo ?? name ?? '')
    rows.push({ date, amount, description: cleanDescription(unescapeXml(label)) || 'Lançamento importado', fitId: tag(block, 'FITID') })
  }
  return { format: 'ofx', rows, skipped, currency: tag(text, 'CURDEF')?.toUpperCase(), signKnown: false }
}
