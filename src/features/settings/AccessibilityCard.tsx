import { Card } from '@/components/ui/primitives'
import { A11yControls } from '@/features/a11y/A11yPanel'

/** As mesmas opções do painel de acessibilidade (o tema fica no cartão Aparência). */
export function AccessibilityCard() {
  return (
    <Card title="Acessibilidade">
      <p className="mb-4 text-sm text-slate-500">Também no botão de acessibilidade do menu, em qualquer tela (atalho: Alt + Shift + A). As escolhas valem para este aparelho.</p>
      <div className="max-w-xl"><A11yControls showTheme={false} /></div>
    </Card>
  )
}
