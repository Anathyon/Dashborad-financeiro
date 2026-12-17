import { act, fireEvent, render } from '@testing-library/react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { blankMissing, optionalNumber, optionalText } from './forms'

describe('optionalNumber / optionalText', () => {
  it('vazio vira undefined', () => {
    expect(optionalNumber('')).toBeUndefined()
    expect(optionalNumber('abc')).toBeUndefined()
    expect(optionalNumber('12.5')).toBe(12.5)
    expect(optionalText('  ')).toBeUndefined()
    expect(optionalText('x')).toBe('x')
  })
})

describe('blankMissing', () => {
  it('troca undefined por "" e mantém o resto', () => {
    expect(blankMissing({ a: undefined, b: 0, c: 'x', d: NaN, e: false })).toEqual({ a: '', b: 0, c: 'x', d: NaN, e: false })
  })
})

// Regressão: com `reset({ campo: undefined })` o React Hook Form mantinha o que tinha sido digitado e o valor
// ia junto no próximo envio (o "IR retido" de um provento passava para o seguinte; as parcelas de uma compra também).
describe('formulário com campos opcionais (blankMissing + shouldUnregister)', () => {
  type V = { amount?: number; note?: string; extra?: number }
  it('o reset limpa o campo e um campo escondido não é enviado', async () => {
    let form: ReturnType<typeof useForm<V>> | null = null
    let setShowExtra: (v: boolean) => void = () => {}
    const empty = (): V => blankMissing<V>({ amount: undefined, note: undefined, extra: undefined })
    function Form() {
      const f = useForm<V>({ shouldUnregister: true, defaultValues: empty() })
      const [showExtra, set] = useState(true)
      form = f
      setShowExtra = set
      return (
        <form>
          <input aria-label="amount" type="number" {...f.register('amount', { setValueAs: optionalNumber })} />
          <input aria-label="note" {...f.register('note', { setValueAs: optionalText })} />
          {showExtra && <input aria-label="extra" type="number" {...f.register('extra', { setValueAs: optionalNumber })} />}
        </form>
      )
    }
    const submit = async () => {
      let values: V | null = null
      await act(async () => { await form!.handleSubmit((v) => { values = v })() })
      return values as V | null
    }

    const view = render(<Form />)
    const amount = view.getByLabelText('amount') as HTMLInputElement
    fireEvent.change(amount, { target: { value: '15' } })
    fireEvent.change(view.getByLabelText('extra'), { target: { value: '7' } })
    expect(await submit()).toMatchObject({ amount: 15, extra: 7 })

    await act(async () => { form!.reset(empty()) })
    expect(amount.value).toBe('')
    expect(await submit()).toEqual({ amount: undefined, note: undefined, extra: undefined })

    fireEvent.change(view.getByLabelText('extra'), { target: { value: '7' } })
    await act(async () => { setShowExtra(false) })
    expect((await submit())?.extra).toBeUndefined()
  })
})
