import { describe, expect, it } from 'vitest'
import type { Transaction } from '@/db'
import { transactionsToCsv } from '@/features/transactions/export'
import { detectColumns, detectDelimiter, parseCsv, splitCsv } from './csv'
import type { ParseResult } from './types'

const rowsOf = (r: ParseResult) => {
  if (!r.ok) throw new Error(r.error)
  return r.rows
}

describe('splitCsv', () => {
  it('respeita aspas, aspas duplicadas e quebras de linha dentro do campo', () => {
    expect(splitCsv('a;"b;c";"diz ""oi"""\r\n\r\n1;"linha\nquebrada";3\n', ';')).toEqual([
      ['a', 'b;c', 'diz "oi"'],
      ['1', 'linha\nquebrada', '3'],
    ])
  })

  it('mantém campos vazios e descarta linhas vazias', () => {
    expect(splitCsv('a,,c\n,,\nx,y,', ',')).toEqual([['a', '', 'c'], ['x', 'y', '']])
  })
})

describe('detectDelimiter', () => {
  it('prefere o ponto e vírgula quando a vírgula só aparece nos valores', () => {
    expect(detectDelimiter('Data;Descrição;Valor\n01/12/2026;Mercado;-50,00\n02/12/2026;Padaria;-12,30')).toBe(';')
  })

  it('reconhece vírgula, tabulação e barra vertical', () => {
    expect(detectDelimiter('date,title,amount\n2026-12-01,Uber,23.45')).toBe(',')
    expect(detectDelimiter('Data\tDescrição\tValor\n01/12/2026\tMercado\t-50,00')).toBe('\t')
    expect(detectDelimiter('Data|Descrição|Valor\n01/12/2026|Mercado|-50,00')).toBe('|')
  })
})

describe('detectColumns', () => {
  it('acha data, descrição e valor pelos nomes que os bancos usam', () => {
    expect(detectColumns(['Data', 'Valor', 'Identificador', 'Descrição'])).toMatchObject({ date: 0, amount: 1, description: [3] })
    expect(detectColumns(['date', 'title', 'amount'])).toMatchObject({ date: 0, description: [1], amount: 2 })
  })

  it('não confunde o valor com o saldo nem com a conversão em dólar', () => {
    expect(detectColumns(['Data', 'Descrição', 'Saldo', 'Valor'])).toMatchObject({ amount: 3 })
    expect(detectColumns(['Data', 'Descrição', 'Valor em US$', 'Valor em R$'])).toMatchObject({ amount: 3 })
  })

  it('usa a data do lançamento, não a contábil', () => {
    expect(detectColumns(['Data Contábil', 'Data Lançamento', 'Descrição', 'Valor'])).toMatchObject({ date: 1 })
  })

  it('null quando falta alguma coluna essencial', () => {
    expect(detectColumns(['Data', 'Descrição'])).toBeNull()
    expect(detectColumns(['Descrição', 'Valor'])).toBeNull()
    expect(detectColumns(['Data', 'Valor'])).toBeNull()
  })
})

describe('parseCsv: extratos de bancos', () => {
  it('conta digital com vírgula como delimitador e ponto decimal', () => {
    const csv = [
      'Data,Valor,Identificador,Descrição',
      '01/12/2026,-23.90,6750a1b2-0001,Compra no débito - Padaria Sao Jose',
      '05/12/2026,5000.00,6750a1b2-0002,Transferência recebida pelo Pix - EMPRESA XYZ LTDA',
      '07/12/2026,-1234.5,6750a1b2-0003,"Pagamento de boleto, condomínio"',
    ].join('\n')
    const result = parseCsv(csv)
    expect(result).toMatchObject({ ok: true, format: 'csv', skipped: 0, signKnown: false })
    expect(rowsOf(result)).toEqual([
      { date: '2026-12-01', amount: -23.9, description: 'Compra no débito - Padaria Sao Jose' },
      { date: '2026-12-05', amount: 5000, description: 'Transferência recebida pelo Pix - EMPRESA XYZ LTDA' },
      { date: '2026-12-07', amount: -1234.5, description: 'Pagamento de boleto, condomínio' },
    ])
  })

  it('fatura de cartão: compras positivas (a prévia decide o sinal)', () => {
    const rows = rowsOf(parseCsv('date,title,amount\n2026-12-01,Uber *Trip,23.45\n2026-12-05,Pagamento recebido,-1200.00\n'))
    expect(rows.map((r) => [r.date, r.description, r.amount])).toEqual([
      ['2026-12-01', 'Uber *Trip', 23.45],
      ['2026-12-05', 'Pagamento recebido', -1200],
    ])
  })

  it('linhas de dados da conta antes do cabeçalho e duas colunas de descrição', () => {
    const csv = [
      'Extrato Conta Corrente ',
      'Conta ;12345678',
      'Período ;01/12/2026 a 15/12/2026',
      'Saldo ;1.234,56',
      '',
      'Data Lançamento;Histórico;Descrição;Valor;Saldo',
      '02/12/2026;Pix enviado ;Maria Silva;-150,00;1.084,56',
      '03/12/2026;Compra no debito;IFOOD *RESTAURANTE;-45,90;1.038,66',
      '05/12/2026;Pix recebido;Empresa XYZ;5.000,00;6.038,66',
    ].join('\r\n')
    expect(rowsOf(parseCsv(csv))).toEqual([
      { date: '2026-12-02', amount: -150, description: 'Pix enviado - Maria Silva' },
      { date: '2026-12-03', amount: -45.9, description: 'Compra no debito - IFOOD *RESTAURANTE' },
      { date: '2026-12-05', amount: 5000, description: 'Pix recebido - Empresa XYZ' },
    ])
  })

  it('colunas separadas de crédito e débito; linhas de saldo ficam de fora', () => {
    const csv = [
      'Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)',
      '01/12/2026;SALDO ANTERIOR;;;;1.000,00',
      '02/12/2026;PAGTO ELETRON COBRANCA ENEL;123;;-180,50;819,50',
      '03/12/2026;TED RECEBIDA;456;2.000,00;;2.819,50',
      '04/12/2026;TARIFA;;;12,90;2.806,60',
      ';S A L D O;;;;2.806,60',
    ].join('\n')
    const result = parseCsv(csv)
    expect(result).toMatchObject({ ok: true, signKnown: true, skipped: 0 })
    expect(rowsOf(result).map((r) => [r.description, r.amount])).toEqual([
      ['PAGTO ELETRON COBRANCA ENEL', -180.5],
      ['TED RECEBIDA', 2000],
      ['TARIFA', -12.9],
    ])
  })

  it('entrada e saída em colunas com "(R$)" grudado e data contábil ao lado', () => {
    const csv = [
      'Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)',
      '02/12/2026,03/12/2026,Pix enviado,Maria Silva,0.00,150.00,850.00',
      '04/12/2026,04/12/2026,Pix recebido,Joao,200.00,0.00,1050.00',
    ].join('\n')
    expect(rowsOf(parseCsv(csv)).map((r) => [r.date, r.description, r.amount])).toEqual([
      ['2026-12-02', 'Pix enviado - Maria Silva', -150],
      ['2026-12-04', 'Pix recebido - Joao', 200],
    ])
  })

  it('coluna de tipo (Entrada/Saída) define o sinal, com tudo entre aspas', () => {
    const csv = [
      '"Data","Lançamento","Detalhes","N° documento","Valor","Tipo Lançamento"',
      '"01/12/2026","Saldo Anterior","","","1000,00","Entrada"',
      '"02/12/2026","Pix - Enviado","Maria","123","150,00","Saída"',
      '"03/12/2026","Pix - Recebido","Joao","124","200,00","Entrada"',
      '"","Saldo do dia","","","1050,00",""',
    ].join('\n')
    const result = parseCsv(csv)
    expect(result).toMatchObject({ ok: true, signKnown: true })
    expect(rowsOf(result).map((r) => [r.description, r.amount])).toEqual([
      ['Pix - Enviado - Maria', -150],
      ['Pix - Recebido - Joao', 200],
    ])
  })

  it('coluna "Tipo" com valores que não dizem o sinal (fatura de cartão) é ignorada: o sinal vem do valor', () => {
    const csv = [
      'Data;Lançamento;Categoria;Tipo;Valor',
      '05/12/2026;Mercado;Supermercado;Compra à vista;-50,00',
      '06/12/2026;Loja;Vestuário;Parcela 1/3;-100,00',
      '07/12/2026;Estorno loja;Vestuário;Estorno;30,00',
    ].join('\n')
    const result = parseCsv(csv)
    expect(result).toMatchObject({ ok: true, signKnown: false })
    expect(rowsOf(result).map((r) => r.amount)).toEqual([-50, -100, 30])
  })

  it('"sep=;" na primeira linha manda no delimitador', () => {
    const rows = rowsOf(parseCsv('sep=;\nData;Descrição;Valor\n01/12/2026;Mercado, padaria e cia;-10,00\n'))
    expect(rows).toEqual([{ date: '2026-12-01', amount: -10, description: 'Mercado, padaria e cia' }])
  })

  it('sem cabeçalho: deduz as colunas pelo conteúdo (o valor vem antes do saldo)', () => {
    const csv = '01/12/2026;MERCADO BOM PRECO;-120,00;880,00\n02/12/2026;FARMACIA POPULAR;-35,50;844,50\n05/12/2026;SALARIO;3000,00;3844,50'
    expect(rowsOf(parseCsv(csv)).map((r) => [r.description, r.amount])).toEqual([
      ['MERCADO BOM PRECO', -120],
      ['FARMACIA POPULAR', -35.5],
      ['SALARIO', 3000],
    ])
  })

  it('conta as linhas com data ou valor ilegível e ignora rodapés', () => {
    const csv = 'Data;Descrição;Valor\n01/12/2026;Mercado;-10,00\n32/12/2026;Data errada;-5,00\n02/12/2026;Sem valor;abc\nTotal;;\n'
    const result = parseCsv(csv)
    expect(rowsOf(result)).toHaveLength(1)
    expect(result).toMatchObject({ skipped: 2 })
  })

  it('erro claro quando não acha as colunas', () => {
    expect(parseCsv('foo;bar\nbaz;qux')).toEqual({ ok: false, error: expect.stringContaining('Não encontramos as colunas') })
  })
})

describe('parseCsv: a planilha exportada pelo próprio app', () => {
  it('volta com tipo, categoria e tags', () => {
    const items: Transaction[] = [
      { id: '1', type: 'expense', description: 'Passagem', amount: 1234.5, category: 'Transporte', date: '2026-12-01', tags: ['viagem', 'reembolsável'] },
      { id: '2', type: 'income', description: 'Salário', amount: 5000, category: 'Salário', date: '2026-12-05' },
      { id: '3', type: 'expense', description: '=HYPERLINK("x")', amount: 10, category: 'Outros', date: '2026-12-06', installment: { group: 'g', index: 2, total: 3 } },
    ]
    expect(rowsOf(parseCsv(transactionsToCsv(items)))).toEqual([
      { date: '2026-12-01', amount: -1234.5, description: 'Passagem', category: 'Transporte', tags: ['viagem', 'reembolsável'] },
      { date: '2026-12-05', amount: 5000, description: 'Salário', category: 'Salário' },
      // a proteção contra fórmula (apóstrofo) continua no texto; a parcela vira parte da descrição
      { date: '2026-12-06', amount: -10, description: `'=HYPERLINK("x") (2/3)`, category: 'Outros' },
    ])
  })
})
