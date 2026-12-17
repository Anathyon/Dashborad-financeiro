/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { createQuoteHandler } from './api/quote.ts'

/**
 * No build, gera /sw.js a partir de pwa/sw.js com a lista dos arquivos do app (para abrir sem rede) e uma
 * versão derivada deles: cada deploy com arquivos novos muda o sw.js, e o navegador instala a versão nova.
 */
function serviceWorker(): Plugin {
  return {
    name: 'findash-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle).filter((f) => f.startsWith('assets/') && !f.endsWith('.map')).sort().map((f) => `/${f}`)
      const version = createHash('sha256').update(assets.join('\n')).digest('hex').slice(0, 12)
      const template = readFileSync(new URL('./pwa/sw.js', import.meta.url), 'utf8')
      const markers = { version: "const VERSION = '__VERSION__'", assets: '[/* __ASSETS__ */]' }
      if (!template.includes(markers.version) || !template.includes(markers.assets)) throw new Error('pwa/sw.js sem os marcadores do build')
      const source = template.replace(markers.version, `const VERSION = '${version}'`).replace(markers.assets, JSON.stringify(assets))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

/** Em desenvolvimento, serve /api/quote com a mesma lógica da Vercel Function. */
function devQuoteProxy(env: Record<string, string>): Plugin {
  const handler = createQuoteHandler({ brapiToken: env.BRAPI_TOKEN, projectId: env.VITE_FIREBASE_PROJECT_ID })
  return {
    name: 'dev-quote-proxy',
    configureServer(server) {
      server.middlewares.use('/api/quote', (req, res) => {
        const headers = new Headers()
        if (req.headers.authorization) headers.set('authorization', req.headers.authorization)
        // handler assíncrono sem tratamento derrubaria o servidor de desenvolvimento por rejeição não capturada
        handler(new Request(`http://localhost/api/quote${new URL(req.url ?? '', 'http://x').search}`, { method: req.method, headers }))
          .then(async (out) => {
            res.statusCode = out.status
            out.headers.forEach((v, k) => res.setHeader(k, v))
            res.end(await out.text())
          })
          .catch((error: unknown) => {
            console.error('[dev-quote-proxy]', error)
            res.statusCode = 500
            res.end()
          })
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss(), devQuoteProxy(env), serviceWorker()],
    // versão do app nos relatórios de erro (o commit, no build da Vercel)
    define: { 'import.meta.env.VITE_RELEASE': JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local') },
    resolve: { alias: { '@': import.meta.dirname + '/src' } },
    build: {
      // O SDK do Firebase (Auth + Firestore) tem ~650 kB e não dá para fatiá-lo mais: o limite padrão (500 kB)
      // só geraria um aviso permanente. 700 kB ainda acusa se o chunk crescer de verdade.
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        output: {
          // Bibliotecas de terceiros mudam raramente: em chunks próprios o navegador as mantém em cache
          // entre deploys do app (só o código do app muda de hash). O Recharts fica de fora de propósito:
          // só as páginas com gráficos o usam e o carregamento sob demanda já o separa.
          codeSplitting: {
            groups: [
              { name: 'firebase', test: /node_modules[\\/](@firebase|firebase)[\\/]/, priority: 3 },
              { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/, priority: 2 },
            ],
          },
        },
      },
    },
    test: { exclude: ['node_modules/**', 'dist/**', 'rules-tests/**', 'e2e/**'], globals: true, environment: 'jsdom', setupFiles: ['./src/test/setup.ts'] },
  }
})
