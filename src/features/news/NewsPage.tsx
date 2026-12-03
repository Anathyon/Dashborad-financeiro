import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { NEWS_SOURCES } from '@/api/news'
import { useNews } from '@/api/queries'
import { Card, ErrorState, PageHeader, Skeleton } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

export function NewsPage() {
  const [sourceId, setSourceId] = useState(NEWS_SOURCES[0].id)
  const source = NEWS_SOURCES.find((s) => s.id === sourceId)!
  const news = useNews(source)

  return (
    <section>
      <PageHeader title="Notícias" subtitle="Mercado financeiro e economia" />
      <div className="mb-4 flex flex-wrap gap-2">
        {NEWS_SOURCES.map((s) => (
          <button key={s.id} onClick={() => setSourceId(s.id)}
            className={cn('rounded-full px-4 py-1.5 text-sm font-medium ring-1', s.id === sourceId ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50')}>
            {s.name}
          </button>
        ))}
      </div>

      {news.isPending ? (
        <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : news.isError ? (
        <ErrorState error={news.error} onRetry={() => news.refetch()}>
          <p className="mt-1">Enquanto isso, você pode ler direto no site:{' '}
            <a href={source.site} target="_blank" rel="noopener noreferrer" className="font-medium underline">{source.name}</a>.
            {NEWS_SOURCES.length > 1 && ' Ou tente outra fonte acima.'}</p>
        </ErrorState>
      ) : (
        <div className="grid gap-3">
          {news.data.slice(0, 20).map((n) => (
            <a key={n.link} href={n.link} target="_blank" rel="noopener noreferrer" className="group block">
              <Card className="flex gap-4 transition group-hover:ring-brand-500">
                {n.image && <img src={n.image} alt="" loading="lazy" className="hidden h-24 w-36 shrink-0 rounded-lg object-cover sm:block" onError={(e) => (e.currentTarget.style.display = 'none')} />}
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold group-hover:text-brand-700">{n.title}</h3>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-500">{n.summary}</p>
                  <p className="mt-2 flex items-center gap-1 text-xs text-slate-400">
                    {source.name} · {formatDistanceToNow(n.publishedAt, { addSuffix: true, locale: ptBR })} <ExternalLink size={12} />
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
