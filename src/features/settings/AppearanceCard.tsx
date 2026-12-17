import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { Card, Chip } from '@/components/ui/primitives'
import { THEME_LABELS, useTheme, type ThemePreference } from '@/lib/theme'

const OPTIONS: [ThemePreference, LucideIcon][] = [['light', Sun], ['dark', Moon], ['system', Monitor]]

export function AppearanceCard() {
  const { preference, theme, setPreference } = useTheme()
  return (
    <Card title="Aparência">
      <div role="group" aria-label="Tema" className="flex flex-wrap gap-2">
        {OPTIONS.map(([value, Icon]) => (
          <Chip key={value} active={preference === value} onClick={() => setPreference(value)} className="inline-flex items-center gap-2">
            <Icon size={16} aria-hidden /> {THEME_LABELS[value]}
          </Chip>
        ))}
      </div>
      <p className="mt-3 text-sm text-slate-500">
        {preference === 'system' ? `Seguindo o sistema do aparelho (agora: ${theme === 'dark' ? 'escuro' : 'claro'}).` : 'A escolha vale para este navegador.'}
        {' '}Relatórios impressos e em PDF saem sempre no tema claro.
      </p>
    </Card>
  )
}
