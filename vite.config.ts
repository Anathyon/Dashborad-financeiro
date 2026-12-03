/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { createQuoteHandler } from './api/quote.ts'

/** Em desenvolvimento, serve /api/quote com a mesma lógica da Vercel Function. */
function devQuoteProxy(env: Record<string, string>): Plugin {
  const handler = createQuoteHandler({ brapiToken: env.BRAPI_TOKEN, projectId: env.VITE_FIREBASE_PROJECT_ID })
  return {
    name: 'dev-quote-proxy',
    configureServer(server) {
      server.middlewares.use('/api/quote', async (req, res) => {
        const headers = new Headers()
        if (req.headers.authorization) headers.set('authorization', req.headers.authorization)
        const out = await handler(new Request(`http://localhost/api/quote${new URL(req.url ?? '', 'http://x').search}`, { method: req.method, headers }))
        res.statusCode = out.status
        out.headers.forEach((v, k) => res.setHeader(k, v))
        res.end(await out.text())
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss(), devQuoteProxy(env)],
    resolve: { alias: { '@': import.meta.dirname + '/src' } },
    test: { exclude: ['node_modules/**', 'dist/**', 'rules-tests/**', 'e2e/**'], globals: true, environment: 'jsdom', setupFiles: ['./src/test/setup.ts'] },
  }
})
