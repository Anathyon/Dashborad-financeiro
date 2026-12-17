import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { Button, Card, Field, inputClass } from '@/components/ui/primitives'
import { priceId, type ManualPrice } from '@/db'
import type { Repo } from '@/lib/collection'
import { brDate } from '@/lib/dates'
import { manualPriceSchema, type ManualPriceForm } from './schema'
import type { PortfolioRow } from './usePortfolio'

/**
 * Preço atual informado à mão: para renda fixa (o saldo do extrato do banco), ativos do exterior e qualquer ativo
 * sem cotação. Vale até ser trocado ou removido; uma cotação automática, quando existe, tem prioridade.
 */
export function ManualPriceCard({ row, repo, today, onClose, onFailed }: {
  row: PortfolioRow; repo: Repo<ManualPrice>; today: string; onClose: () => void; onFailed: (ticker: string) => void
}) {
  const { p, manual } = row
  const symbol = p.currency === 'USD' ? 'US$' : 'R$'
  const { register, handleSubmit, setFocus, formState: { errors } } = useForm<ManualPriceForm>({
    resolver: zodResolver(manualPriceSchema),
    defaultValues: { price: manual?.price ?? NaN },
  })
  useEffect(() => { setFocus('price') }, [setFocus])

  const id = priceId(p.key)
  const onSubmit = handleSubmit(({ price }) => {
    // otimista como as demais gravações: o cartão fecha na hora e a falha aparece na aba
    repo.upsert(id, { price, date: today }).catch(() => onFailed(p.ticker))
    onClose()
  })

  return (
    <Card title={`Preço atual de ${p.ticker}`}>
      <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-64">
          <Field label={`Preço por unidade (${symbol})`} error={errors.price?.message}
            hint={p.assetClass === 'fixed-income' ? 'Saldo bruto do extrato ÷ quantidade' : manual ? `Informado em ${brDate(manual.date)}` : undefined}>
            <input type="number" inputMode="decimal" step="any" min={0} className={inputClass} {...register('price', { valueAsNumber: true })} />
          </Field>
        </div>
        <Button>Salvar preço</Button>
        {manual && (
          <Button type="button" variant="ghost" onClick={() => { void repo.remove(id); onClose() }}>Remover preço informado</Button>
        )}
        <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
      </form>
    </Card>
  )
}
