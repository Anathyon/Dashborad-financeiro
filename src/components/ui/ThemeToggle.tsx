import { Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useTheme } from '@/lib/theme'

/** Atalho claro/escuro (a opção "Do sistema" fica em Configurações → Aparência e no painel de acessibilidade). */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setPreference } = useTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  const Icon = theme === 'dark' ? Sun : Moon
  return (
    <button
      type="button"
      onClick={() => setPreference(next)}
      aria-label={next === 'dark' ? 'Usar tema escuro' : 'Usar tema claro'}
      title={next === 'dark' ? 'Tema escuro' : 'Tema claro'}
      className={cn('rounded-lg p-2 text-slate-600 hover:bg-slate-100', className)}
    >
      <Icon size={16} aria-hidden />
    </button>
  )
}
