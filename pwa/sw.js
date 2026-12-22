// Service worker do Prumo. Modelo: o build preenche a versão e a lista de arquivos (ver vite.config.ts).
// Objetivo: o app abrir sem rede. Os dados vêm do cache local do Firestore; aqui só ficam os arquivos do app.
//  - páginas (navegação): rede primeiro, e a última versão guardada se estiver sem conexão;
//  - /assets/* (nomes com hash, nunca mudam): do cache, buscando na rede só o que faltar;
//  - outros arquivos do próprio site (ícones, manifesto): cache, atualizado em segundo plano;
//  - /api/* e qualquer outro domínio (Firebase, Google, Banco Central, cotações): sempre a rede, nunca guardados;
//  - /__/* (páginas do próprio Firebase Hosting, como a do login com Google) e iframes: sempre a rede, nunca guardados.
const VERSION = '__VERSION__'
const CACHE = `prumo-${VERSION}`
// o app se chamava FinDash: os caches "findash-*" também são versões antigas dele
const OWN_CACHES = /^(prumo|findash)-/
const PRECACHE = ['/', '/manifest.webmanifest', '/favicon.svg', '/theme-init.js', '/icons/icon-192.png', ...[/* __ASSETS__ */]]

self.addEventListener('install', (event) => {
  // Sem skipWaiting: a versão nova assume quando as abas da antiga fecharem, para uma página aberta
  // não perder os arquivos da versão que ela já carregou.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => OWN_CACHES.test(k) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const isCacheable = (response) => response.ok && response.type === 'basic'

async function networkFirstPage(request) {
  const cache = await caches.open(CACHE)
  try {
    const response = await fetch(request)
    // Toda rota devolve o mesmo index.html (SPA): guardado como "/".
    if (isCacheable(response) && (response.headers.get('content-type') ?? '').includes('text/html')) {
      await cache.put('/', response.clone())
    }
    return response
  } catch (error) {
    const cached = await cache.match('/')
    if (cached) return cached
    throw error
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (isCacheable(response)) await cache.put(request, response.clone())
  return response
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request)
  const refresh = fetch(request).then(async (response) => {
    if (isCacheable(response)) await cache.put(request, response.clone())
    return response
  })
  if (cached) {
    event.waitUntil(refresh.catch(() => undefined))
    return cached
  }
  return refresh
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/__/')) return
  if (request.mode === 'navigate') {
    // só a janela do app vira a cópia para abrir sem rede: um iframe (ex.: o do login) não pode substituí-la
    if (!request.destination || request.destination === 'document') event.respondWith(networkFirstPage(request))
  } else if (url.pathname.startsWith('/assets/')) event.respondWith(cacheFirst(request))
  else event.respondWith(staleWhileRevalidate(request, event))
})

// Clique no lembrete: volta para uma aba aberta do app (ou abre uma) na página indicada.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url ?? '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin)
      if (open) return open.focus().then((w) => (w && w.url !== target ? w.navigate(target) : w))
      return self.clients.openWindow(target)
    }),
  )
})
