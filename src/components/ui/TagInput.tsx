import { X } from 'lucide-react'
import { useId, useState, type KeyboardEvent } from 'react'
import { addTags } from '@/features/transactions/tags'
import { cn } from '@/lib/cn'
import { inputClass } from './primitives'

const NO_SUGGESTIONS: readonly string[] = []

/**
 * Campo de etiquetas: digite e use Enter, vírgula ou espaço para confirmar (ao sair do campo também). Cada tag vira
 * uma "pílula" com botão de remover; Backspace com o campo vazio remove a última. `suggestions` alimenta o autocompletar.
 */
export function TagInput({ value, onChange, suggestions = NO_SUGGESTIONS, max, id, 'aria-invalid': invalid, 'aria-describedby': describedBy }: {
  value: readonly string[]
  onChange: (tags: string[]) => void
  suggestions?: readonly string[]
  max: number
  id?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}) {
  const [draft, setDraft] = useState('')
  const listId = useId()
  const full = value.length >= max

  const commit = (text: string) => {
    const next = addTags(value, text)
    if (next.length !== value.length) onChange(next)
    setDraft('')
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && draft.trim()) { e.preventDefault(); commit(draft) } // com texto, Enter confirma a tag em vez de enviar o formulário
    else if (e.key === 'Backspace' && draft === '' && value.length > 0) onChange(value.slice(0, -1))
  }

  return (
    <div className={cn(inputClass, 'flex flex-wrap items-center gap-1.5 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-1 has-[input:focus-visible]:outline-brand-600')}>
      {value.map((tag) => (
        <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pl-2 pr-1 text-xs font-medium text-brand-700">
          #{tag}
          <button type="button" aria-label={`Remover tag ${tag}`} onClick={() => onChange(value.filter((t) => t !== tag))}
            className="rounded-full p-0.5 hover:bg-brand-100 focus-visible:outline-2 focus-visible:outline-brand-600">
            <X size={12} aria-hidden />
          </button>
        </span>
      ))}
      <input
        id={id} aria-describedby={describedBy} aria-invalid={invalid}
        list={listId} autoComplete="off" value={draft} disabled={full}
        placeholder={full ? `Limite de ${max} tags` : value.length === 0 ? 'Ex.: viagem, reembolsável' : ''}
        onChange={(e) => {
          const text = e.target.value
          const picked = (e.nativeEvent as InputEvent).inputType === 'insertReplacementText' // escolheu uma sugestão da lista
          if (picked || /[\s,;]/.test(text)) commit(text)
          else setDraft(text)
        }}
        onKeyDown={onKeyDown}
        onBlur={() => { if (draft.trim()) commit(draft) }}
        className="min-w-24 flex-1 bg-transparent py-0 outline-none disabled:cursor-not-allowed"
      />
      <datalist id={listId}>
        {suggestions.filter((s) => !value.includes(s)).map((s) => <option key={s} value={s} />)}
      </datalist>
    </div>
  )
}
