/** 'symbol': o código do ativo não tem formato válido (resposta 400 do proxy de cotações). */
export type HttpErrorKind = 'offline' | 'timeout' | 'network' | 'http' | 'parse' | 'symbol'

export class HttpError extends Error {
  readonly kind: HttpErrorKind
  readonly status?: number
  /** código do erro no corpo da resposta ({ "error": "plan_limit" }), quando o serviço manda um */
  readonly code?: string
  constructor(kind: HttpErrorKind, message: string, status?: number, code?: string) {
    super(message)
    this.name = 'HttpError'
    this.kind = kind
    this.status = status
    this.code = code
  }
}

/** O código de erro que o serviço mandou no corpo, se for JSON pequeno no formato { "error": "..." }. */
async function errorCode(res: Response): Promise<string | undefined> {
  try {
    if (!res.headers.get('content-type')?.includes('json')) return undefined
    const body: unknown = await res.json()
    const code = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined
    return typeof code === 'string' && /^[a-z_]{1,40}$/.test(code) ? code : undefined
  } catch {
    return undefined
  }
}

/** fetch + JSON com timeout e erros tipados (para mensagens amigáveis na UI). */
export async function fetchJson<T>(url: string, opts: { timeoutMs?: number; signal?: AbortSignal; headers?: Record<string, string> } = {}): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new HttpError('offline', 'Sem conexão com a internet')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 10_000)
  opts.signal?.addEventListener('abort', () => controller.abort())
  let res: Response
  try {
    res = await fetch(url, { signal: controller.signal, headers: opts.headers })
  } catch (e) {
    if (opts.signal?.aborted) throw e
    if ((e as Error).name === 'AbortError') throw new HttpError('timeout', 'Tempo esgotado')
    throw new HttpError('network', 'Falha de rede')
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) throw new HttpError('http', `HTTP ${res.status}`, res.status, await errorCode(res))
  try {
    return (await res.json()) as T
  } catch {
    throw new HttpError('parse', 'Resposta inválida')
  }
}

export interface FriendlyError {
  title: string
  hint: string
}

export function friendlyError(error: unknown): FriendlyError {
  if (error instanceof HttpError) {
    switch (error.kind) {
      case 'offline':
        return { title: 'Você está sem conexão', hint: 'Verifique sua internet e tente novamente.' }
      case 'timeout':
        return { title: 'O serviço demorou para responder', hint: 'Pode ser uma instabilidade momentânea. Tente de novo.' }
      case 'network':
        return { title: 'Não conseguimos acessar o serviço', hint: 'Verifique sua conexão ou tente novamente em instantes.' }
      case 'parse':
        return { title: 'Recebemos uma resposta inesperada', hint: 'O serviço pode ter mudado. Tente novamente mais tarde.' }
      case 'symbol':
        return { title: 'Código de ativo inválido', hint: 'Use o código da B3, como PETR4 ou HGLG11.' }
      case 'http':
        if (error.code === 'plan_limit')
          return { title: 'Dado fora do plano de cotações', hint: 'Este período ou informação não faz parte do plano atual do provedor de dados.' }
        if (error.code === 'daily_limit')
          return { title: 'Você chegou ao limite de consultas de hoje', hint: 'O que já foi carregado continua disponível. Amanhã o limite recomeça.' }
        if (error.status === 401 || error.status === 403)
          return { title: 'Acesso não autorizado', hint: 'Sua sessão pode ter expirado. Saia e entre novamente.' }
        if (error.status === 404)
          return { title: 'Não encontramos esse dado', hint: 'Confira se o código do ativo está correto.' }
        if (error.status === 429)
          return { title: 'Limite de consultas atingido', hint: 'Aguarde alguns minutos antes de tentar novamente.' }
        if ((error.status ?? 0) >= 500)
          return { title: 'O serviço está instável', hint: 'O provedor está com problemas. Tente novamente em instantes.' }
    }
  }
  return { title: 'Algo deu errado', hint: 'Tente novamente em instantes.' }
}

/** Não vale repetir requisições quando o erro é definitivo. */
export function shouldRetry(failureCount: number, error: unknown) {
  if (error instanceof HttpError) {
    if (error.kind === 'offline' || error.kind === 'symbol') return false
    if (error.kind === 'http' && [400, 401, 403, 404, 429].includes(error.status ?? 0)) return false
  }
  return failureCount < 2
}
