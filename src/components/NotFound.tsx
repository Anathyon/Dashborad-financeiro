import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/ui/primitives'

export function NotFound() {
  return (
    <section>
      <PageHeader title="Página não encontrada" subtitle="O endereço que você abriu não existe ou foi movido." />
      <Link to="/" className="inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover">
        Ir para a visão geral
      </Link>
    </section>
  )
}
