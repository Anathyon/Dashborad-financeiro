/**
 * Telemetria opcional e sem dados pessoais. Nada acontece sem configuração:
 *  - VITE_SENTRY_DSN: envia erros do app para o Sentry (formato "envelope", sem o SDK). Vai só o tipo e a
 *    mensagem do erro (com e-mails e tokens apagados), a pilha de chamadas, o caminho da página sem
 *    parâmetros, o navegador e a versão do app. Nunca nome, e-mail, uid, valores ou o conteúdo da tela.
 *  - VITE_VERCEL_ANALYTICS=true: carrega o Web Analytics e o Speed Insights da Vercel (sem cookies, agregados).
 */

const MAX_EVENTS = 10 // por carregamento da página: um erro em laço não vira uma enxurrada

export interface SentryDsn { key: string; host: string; projectId: string; protocol: string }

/** "https://CHAVE@o1.ingest.sentry.io/123" → partes; inválido → undefined. */
export function parseDsn(dsn: string | undefined): SentryDsn | undefined {
  if (!dsn) return undefined
  try {
    const url = new URL(dsn)
    const projectId = url.pathname.replace(/^\/+|\/+$/g, '')
    if (!url.username || !/^\d+$/.test(projectId) || (url.protocol !== 'https:' && url.protocol !== 'http:')) return undefined
    return { key: url.username, host: url.host, projectId, protocol: url.protocol }
  } catch {
    return undefined
  }
}

/**
 * Tira de textos de erro o que pode identificar alguém: e-mails, tokens longos, ids do Firebase (uid de 28 caracteres,
 * ids de documento de 20, caminhos como users/<uid>/...) e sequências numéricas longas.
 */
export function scrub(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[e-mail]')
    .replace(/\b(users|households|memberships|members|invites)\/[^/\s]+/g, '$1/[id]')
    .replace(/\b[\w-]{32,}\b/g, '[token]')
    // letras e números misturados, 20 ou mais: ids gerados (códigos como auth/requires-recent-login não têm números)
    .replace(/\b(?=[\w-]*\d)(?=[\w-]*[a-zA-Z])[\w-]{20,}\b/g, '[id]')
    .replace(/\d{6,}/g, '[número]')
    .slice(0, 500)
}

export interface Frame { filename: string; function: string; lineno?: number; colno?: number; in_app: boolean }

/** Pilha do Chrome/Edge ("at f (url:1:2)") e do Firefox/Safari ("f@url:1:2") → quadros, do mais antigo ao mais recente. */
export function parseStack(stack: string | undefined, origin: string): Frame[] {
  if (!stack) return []
  const frames: Frame[] = []
  for (const line of stack.split('\n')) {
    const chrome = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line)
    const gecko = chrome ? null : /^\s*(.*?)@(.+?):(\d+):(\d+)$/.exec(line)
    const m = chrome ?? gecko
    if (!m) continue
    const file = (m[2] ?? '').split('?')[0]!
    frames.push({
      filename: file.startsWith(origin) ? file.slice(origin.length) || '/' : file,
      function: m[1] || '?',
      lineno: Number(m[3]),
      colno: Number(m[4]),
      in_app: file.startsWith(origin),
    })
  }
  return frames.reverse()
}

const hex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('')

/** Evento do Sentry, só com o necessário para entender a falha. */
export function buildEvent(error: unknown, ctx: { origin: string; path: string; userAgent: string; release: string; environment: string; source: string }) {
  const err = error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Erro sem mensagem')
  return {
    event_id: hex(16),
    timestamp: Date.now() / 1000,
    platform: 'javascript',
    level: 'error',
    release: `prumo@${ctx.release}`,
    environment: ctx.environment,
    tags: { origem: ctx.source, online: String(typeof navigator === 'undefined' ? true : navigator.onLine) },
    request: { url: `${ctx.origin}${ctx.path}`, headers: { 'User-Agent': ctx.userAgent } },
    exception: { values: [{ type: err.name || 'Error', value: scrub(err.message), stacktrace: { frames: parseStack(err.stack, ctx.origin) } }] },
  }
}

export function envelope(dsn: SentryDsn, event: ReturnType<typeof buildEvent>): { url: string; body: string } {
  const url = `${dsn.protocol}//${dsn.host}/api/${dsn.projectId}/envelope/?sentry_key=${encodeURIComponent(dsn.key)}&sentry_version=7`
  const header = { event_id: event.event_id, sent_at: new Date().toISOString() }
  return { url, body: `${JSON.stringify(header)}\n${JSON.stringify({ type: 'event' })}\n${JSON.stringify(event)}` }
}

let dsn: SentryDsn | undefined
let sent = 0
const seen = new Set<string>()

/** Registra um erro (sem efeito quando o Sentry não está configurado). */
export function reportError(error: unknown, source = 'manual') {
  if (!dsn || sent >= MAX_EVENTS) return
  const key = error instanceof Error ? `${error.name}:${error.message}` : String(error)
  if (seen.has(key)) return
  seen.add(key)
  sent++
  const event = buildEvent(error, {
    origin: location.origin,
    path: location.pathname, // sem ?query nem #hash
    userAgent: navigator.userAgent,
    release: String(import.meta.env.VITE_RELEASE ?? 'dev'),
    environment: import.meta.env.MODE,
    source,
  })
  const { url, body } = envelope(dsn, event)
  // text/plain: requisição "simples", sem pré-verificação de CORS; keepalive: sai mesmo se a página fechar
  fetch(url, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }).catch(() => undefined)
}

function loadScript(src: string) {
  const s = document.createElement('script')
  s.src = src
  s.defer = true
  document.head.append(s)
}

/** Chamado uma vez na inicialização. */
export function initTelemetry(env: Record<string, unknown> = import.meta.env) {
  dsn = parseDsn(String(env.VITE_SENTRY_DSN ?? '').trim() || undefined)
  if (dsn) {
    window.addEventListener('error', (e) => reportError(e.error ?? e.message, 'window.onerror'))
    window.addEventListener('unhandledrejection', (e) => reportError(e.reason, 'promessa sem tratamento'))
  }
  if (env.VITE_VERCEL_ANALYTICS === 'true' && env.PROD) {
    // scripts servidos pela própria Vercel no mesmo domínio (CSP 'self'); só funcionam com o recurso ativo no painel
    loadScript('/_vercel/insights/script.js')
    loadScript('/_vercel/speed-insights/script.js')
  }
}

/** Só para testes. */
export const resetTelemetryForTests = () => { dsn = undefined; sent = 0; seen.clear() }
