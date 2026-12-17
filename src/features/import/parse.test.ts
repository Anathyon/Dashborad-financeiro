import { describe, expect, it } from 'vitest'
import { MAX_ROWS, parseStatement } from './parse'

describe('parseStatement', () => {
  it('decide entre OFX e CSV pelo conteúdo', () => {
    const ofx = parseStatement('OFXHEADER:100\n<OFX><STMTTRN><DTPOSTED>20261201<TRNAMT>-10.00<MEMO>Mercado</STMTTRN></OFX>')
    expect(ofx).toMatchObject({ ok: true, format: 'ofx', rows: [{ date: '2026-12-01', amount: -10, description: 'Mercado' }] })
    const csv = parseStatement('Data;Descrição;Valor\n01/12/2026;Mercado;-10,00')
    expect(csv).toMatchObject({ ok: true, format: 'csv', rows: [{ date: '2026-12-01', amount: -10, description: 'Mercado' }] })
  })

  it('explica quando o arquivo é PDF, vazio ou grande demais', () => {
    expect(parseStatement('%PDF-1.7 ...')).toEqual({ ok: false, error: expect.stringContaining('PDF') })
    expect(parseStatement('Data;Descrição;Valor\n')).toEqual({ ok: false, error: 'Nenhum lançamento encontrado no arquivo.' })
    const big = ['Data;Descrição;Valor', ...Array.from({ length: MAX_ROWS + 1 }, (_, i) => `01/12/2026;Item ${i};-1,00`)].join('\n')
    expect(parseStatement(big)).toEqual({ ok: false, error: expect.stringContaining('o limite é 3.000') })
  })
})
