const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const formatBRL = (v: number) => brl.format(v)
export const formatPct = (v: number, digits = 2) => `${v.toFixed(digits).replace('.', ',')}%`
