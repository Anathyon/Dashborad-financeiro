import { StatCard } from '@/components/ui/primitives'
export const Stats = ({ items }: { items: { label: string; value: string; tone?: 'good' | 'bad' | 'neutral'; hint?: string }[] }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map((i) => <StatCard key={i.label} {...i} />)}</div>
)
export const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-lg bg-slate-100 p-4 text-sm text-slate-600">{children}</p>
)
