import { csvCell, toCsv } from './csv'

describe('csvCell', () => {
  it('texto simples passa sem aspas', () => {
    expect(csvCell('Mercado')).toBe('Mercado')
  })
  it('protege separador, aspas e quebra de linha', () => {
    expect(csvCell('a;b')).toBe('"a;b"')
    expect(csvCell('diz "oi"')).toBe('"diz ""oi"""')
    expect(csvCell('linha1\nlinha2')).toBe('"linha1\nlinha2"')
  })
  it('neutraliza injeção de fórmula em texto', () => {
    for (const evil of ['=1+1', '+SOMA(A1)', '-2+3', '@cmd', '\t=x']) expect(csvCell(evil).startsWith("'")).toBe(true)
  })
  it('números usam vírgula decimal e não são tratados como fórmula', () => {
    expect(csvCell(-1500.5)).toBe('-1500,5')
    expect(csvCell(1234567.89)).toBe('1234567,89')
    expect(csvCell(0)).toBe('0')
  })
  it('número inválido vira célula vazia', () => {
    expect(csvCell(NaN)).toBe('')
  })
})

describe('toCsv', () => {
  it('junta com ; e CRLF, com BOM para o Excel', () => {
    const out = toCsv([['Data', 'Valor'], ['2026-12-01', -10.25]])
    expect(out).toBe('﻿Data;Valor\r\n2026-12-01;-10,25\r\n')
  })
})
