import { PageHeader } from '@/components/ui/primitives'
import { CategoriesCard } from '@/features/categories/CategoriesCard'
import { HouseholdCard } from '@/features/households/HouseholdCard'
import { ImportRulesCard } from '@/features/import/ImportRulesCard'
import { AppearanceCard } from './AppearanceCard'
import { DataCard } from './DataCard'
import { InstallCard } from './InstallCard'
import { SecurityCard } from './SecurityCard'

export function SettingsPage() {
  return (
    <section className="space-y-6">
      <PageHeader title="Configurações" subtitle="Casa compartilhada, categorias, aparência, segurança e seus dados" />
      <HouseholdCard />
      <CategoriesCard />
      <ImportRulesCard />
      <AppearanceCard />
      <InstallCard />
      <SecurityCard />
      <DataCard />
    </section>
  )
}
