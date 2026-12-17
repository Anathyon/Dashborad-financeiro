import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { NEWS_SOURCES } from '@/api/news'
import { useNews } from '@/api/queries'
import { Card, Chip, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'

export function NewsPage() {
  const [sourceId, setSourceId] = useState(NEWS_SOURCES[0]!.id)
  const source = NEWS_SOURCES.find((s) => s.id === sourceId)!
  const news = useNews(source)

  return (
    <section>
      <PageHeader title="Notícias" subtitle="Mercado financeiro e economia" />
      <div className="mb-4 flex flex-wrap gap-2">
        {NEWS_SOURCES.map((s) => (
          <Chip key={s.id} active={s.id === sourceId} onClick={() => setSourceId(s.id)}>{s.name}</Chip>
        ))}
      </div>

      {news.isPending ? (
        <div className="space-y-3" role="status" aria-label="Carregando notícias">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : news.isError ? (
        <ErrorState error={news.error} onRetry={() => news.refetch()}>
          <p className="mt-1">Enquanto isso, você pode ler direto no site:{' '}
            <a href={source.site} target="_blank" rel="noopener noreferrer" className="font-medium underline">{source.name}</a>.
            {NEWS_SOURCES.length > 1 && ' Ou tente outra fonte acima.'}</p>
        </ErrorState>
      ) : news.data.length === 0 ? (
        <p className="rounded-xl bg-surface p-6 text-slate-500 ring-1 ring-slate-200">Nenhuma notícia disponível nesta fonte agora. Tente outra fonte acima.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {news.data.slice(0, 20).map((n) => (
            <a key={n.link} href={n.link} target="_blank" rel="noopener noreferrer" className="group block">
              <Card className="flex gap-4 transition group-hover:ring-brand-500">
                {n.image && <img src={n.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="hidden h-24 w-36 shrink-0 rounded-lg object-cover sm:block" onError={(e) => (e.currentTarget.style.display = 'none')} />}
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold group-hover:text-brand-700">{n.title}</h2>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-500">{n.summary}</p>
                  <p className="mt-2 flex items-center gap-1 text-xs text-slate-500">
                    {source.name}{n.publishedAt && ` · ${formatDistanceToNow(n.publishedAt, { addSuffix: true, locale: ptBR })}`} <ExternalLink size={12} aria-hidden />
                    <span className="sr-only">(abre em nova aba)</span>
                  </p>
                </div>
              </Card>
            </a>
          ))}
        </div>
      )}
    </section>
  )
}
