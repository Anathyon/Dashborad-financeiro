import { describe, expect, it } from 'vitest'
import { decodeStatement } from './decode'
import { looksLikeOfx, parseOfx } from './ofx'

/** OFX 1.x (SGML) como os bancos brasileiros exportam: folhas sem fechamento, CHARSET 1252. */
const SGML = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>20261215120000[-3:BRT]<LANGUAGE>POR</SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><TRNUID>1<STMTRS><CURDEF>BRL
<BANKACCTFROM><BANKID>0341<ACCTID>12345-6<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><DTSTART>20261201<DTEND>20261215
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261202120000[-3:BRT]
<TRNAMT>-23.90
<FITID>202612020001
<MEMO>PADARIA SÃO JOSÉ
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261205
<TRNAMT>5000,00
<FITID>202612050001
<NAME>EMPRESA XYZ LTDA
<MEMO>SALARIO
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261231
<TRNAMT>abc
<FITID>bad
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261210
<TRNAMT>-150.00
<FITID>202612100001
<NAME>CONTA DE LUZ
</BANKTRANLIST>
<LEDGERBAL><BALAMT>4826.10<DTASOF>20261215</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>
`

/** OFX 2.x (XML) de cartão de crédito. */
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="211" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>
<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CURDEF>usd</CURDEF><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261203</DTPOSTED><TRNAMT>-89.90</TRNAMT><FITID>a1</FITID><NAME>NETFLIX.COM</NAME><MEMO>NETFLIX.COM</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261204</DTPOSTED><TRNAMT>-10.00</TRNAMT><FITID>a2</FITID><MEMO>Tom &amp; Jerry&apos;s</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261205</DTPOSTED><TRNAMT>0.00</TRNAMT><FITID>a3</FITID><MEMO>Estorno zerado</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261206</DTPOSTED><TRNAMT>12.00</TRNAMT><FITID>a4</FITID></STMTTRN>
</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`

/** O mesmo texto gravado em Windows-1252, como o arquivo chega do banco. */
const latin1 = (text: string) => Uint8Array.from([...text].map((c) => {
  const code = c.charCodeAt(0)
  if (code > 255) throw new Error(`fora do Latin-1: ${c}`)
  return code
}))

describe('parseOfx', () => {
  it('lê o OFX 1.x dos bancos (SGML), com acentos em Windows-1252', () => {
    const statement = parseOfx(decodeStatement(latin1(SGML)))
    expect(statement.format).toBe('ofx')
    expect(statement.currency).toBe('BRL')
    expect(statement.rows).toEqual([
      { date: '2026-12-02', amount: -23.9, description: 'PADARIA SÃO JOSÉ', fitId: '202612020001' },
      // NAME e MEMO diferentes: os dois entram na descrição; valor com vírgula decimal
      { date: '2026-12-05', amount: 5000, description: 'EMPRESA XYZ LTDA SALARIO', fitId: '202612050001' },
      // último lançamento sem </STMTTRN>: termina no </BANKTRANLIST>
      { date: '2026-12-10', amount: -150, description: 'CONTA DE LUZ', fitId: '202612100001' },
    ])
    expect(statement.skipped).toBe(1)
    expect(statement.signKnown).toBe(false)
  })

  it('lê o OFX 2.x (XML), desfaz as entidades e ignora valor zero', () => {
    const statement = parseOfx(XML)
    expect(statement.currency).toBe('USD')
    expect(statement.rows.map((r) => [r.date, r.amount, r.description])).toEqual([
      ['2026-12-03', -89.9, 'NETFLIX.COM'],
      ['2026-12-04', -10, "Tom & Jerry's"],
      ['2026-12-06', 12, 'Lançamento importado'],
    ])
    expect(statement.skipped).toBe(1)
  })

  it('reconhece OFX pelo cabeçalho', () => {
    expect(looksLikeOfx(SGML)).toBe(true)
    expect(looksLikeOfx(XML)).toBe(true)
    expect(looksLikeOfx('Data;Descrição;Valor\n01/12/2026;Mercado;-10,00')).toBe(false)
  })
})

describe('decodeStatement', () => {
  it('lê UTF-8 (e tira o BOM)', () => {
    const bytes = new TextEncoder().encode('﻿Alimentação;São Paulo')
    expect(decodeStatement(bytes)).toBe('Alimentação;São Paulo')
  })

  it('cai para Windows-1252 quando os bytes não são UTF-8', () => {
    expect(decodeStatement(latin1('Padaria São José'))).toBe('Padaria São José')
    // 0x80 é o euro no Windows-1252 (no Latin-1 puro seria um caractere de controle)
    expect(decodeStatement(new Uint8Array([0x80, 0x20, 0x31, 0x30]))).toBe('€ 10')
  })

  it('aceita ArrayBuffer', () => {
    expect(decodeStatement(new TextEncoder().encode('ok').buffer)).toBe('ok')
  })
})
