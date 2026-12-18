import { PageHeader } from '@/components/ui/primitives'
import { CategoriesCard } from '@/features/categories/CategoriesCard'
import { HouseholdCard } from '@/features/households/HouseholdCard'
import { ImportRulesCard } from '@/features/import/ImportRulesCard'
import { AccessibilityCard } from './AccessibilityCard'
import { AppearanceCard } from './AppearanceCard'
import { DataCard } from './DataCard'
import { InstallCard } from './InstallCard'
import { SecurityCard } from './SecurityCard'

export function SettingsPage() {
  return (
    <section className="space-y-6">
      <PageHeader title="Configurações" subtitle="Casa compartilhada, categorias, aparência, acessibilidade, segurança e seus dados" />
      <HouseholdCard />
      <CategoriesCard />
      <ImportRulesCard />
      <AppearanceCard />
      <AccessibilityCard />
      <InstallCard />
      <SecurityCard />
      <DataCard />
    </section>
  )
}
