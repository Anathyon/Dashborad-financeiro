import { fetchJson } from '@/lib/http'
import { safeHttpUrl } from '@/lib/safeUrl'

/** Notícias via feeds RSS públicos convertidos pelo rss2json (gratuito, sem chave). */
export interface NewsSource { id: string; name: string; feed: string; site: string }

export const NEWS_SOURCES: NewsSource[] = [
  { id: 'infomoney', name: 'InfoMoney', feed: 'https://www.infomoney.com.br/feed/', site: 'https://www.infomoney.com.br/' },
  { id: 'g1', name: 'g1 Economia', feed: 'https://g1.globo.com/rss/g1/economia/', site: 'https://g1.globo.com/economia/' },
  { id: 'moneytimes', name: 'Money Times', feed: 'https://www.moneytimes.com.br/feed/', site: 'https://www.moneytimes.com.br/' },
]

export interface NewsItem {
  title: string
  link: string
  summary: string
  image?: string
  /** ausente quando o feed traz uma data ilegível */
  publishedAt?: Date
}

interface Raw {
  status: string
  items?: { title?: string; link?: string; pubDate?: string; description?: string; thumbnail?: string; enclosure?: { link?: string } }[]
}

const stripHtml = (html = '') => new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() ?? ''

/** rss2json devolve "yyyy-MM-dd HH:mm:ss" em UTC. Data ilegível vira undefined (e não "Invalid Date"). */
function parsePubDate(value?: string): Date | undefined {
  if (!value) return undefined
  const date = new Date(value.replace(' ', 'T') + 'Z')
  return Number.isNaN(date.getTime()) ? undefined : date
}

export async function fetchNews(source: NewsSource): Promise<NewsItem[]> {
  const data = await fetchJson<Raw>(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(source.feed)}`)
  if (data.status !== 'ok' || !data.items) throw new Error('Feed indisponível')
  return data.items.flatMap((i) => {
    const link = safeHttpUrl(i.link)
    const title = i.title?.trim()
    if (!link || !title) return [] // descarta itens com esquema perigoso ou sem título
    return [{
      title,
      link,
      summary: stripHtml(i.description).slice(0, 200),
      image: safeHttpUrl(i.thumbnail || i.enclosure?.link),
      publishedAt: parsePubDate(i.pubDate),
    }]
  })
}
