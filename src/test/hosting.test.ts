import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O mesmo app sai em dois endereços: Vercel (vercel.json) e Firebase Hosting (firebase.json). Os cabeçalhos de segurança
 * precisam ser os mesmos nos dois; a única diferença é a CSP do Firebase liberar o proxy da Vercel (o token da brapi
 * só existe lá), no endereço que o build do Firebase usa (.env.firebase).
 */
interface Header { key: string; value: string }
interface Rule { source: string; headers: Header[] }
// o vitest roda na raiz do projeto (no jsdom, import.meta.url não é um caminho de arquivo)
const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')
const vercel = JSON.parse(read('vercel.json')) as { headers: Rule[]; rewrites: { source: string; destination: string }[] }
const firebase = JSON.parse(read('firebase.json')) as { hosting: { public: string; headers: Rule[]; rewrites: { source: string; destination: string }[] } }
const api = /^VITE_QUOTE_API_URL=(.+)$/m.exec(read('.env.firebase'))?.[1]?.trim()

const toMap = (rule: Rule | undefined) => new Map((rule?.headers ?? []).map((h) => [h.key, h.value]))
const vercelAll = toMap(vercel.headers.find((r) => r.source === '/(.*)'))
const firebaseAll = toMap(firebase.hosting.headers.find((r) => r.source === '**'))

describe('Firebase Hosting × Vercel', () => {
  it('o build do Firebase aponta para o proxy da Vercel (https, sem caminho)', () => {
    expect(api).toMatch(/^https:\/\/[a-z0-9.-]+$/)
  })

  it('mesmos cabeçalhos de segurança; a CSP do Firebase só acrescenta o proxy ao connect-src', () => {
    for (const [key, value] of vercelAll) {
      if (key === 'Content-Security-Policy') expect(firebaseAll.get(key)).toBe(value.replace("connect-src 'self' ", `connect-src 'self' ${api} `))
      else expect(firebaseAll.get(key), key).toBe(value)
    }
  })

  it('as páginas sempre conferem a versão nova; arquivos com hash ficam em cache por 1 ano', () => {
    expect(firebaseAll.get('Cache-Control')).toBe('no-cache')
    const vercelAssets = toMap(vercel.headers.find((r) => r.source === '/assets/(.*)'))
    // a regra de /assets vem depois da geral: no Firebase, a última que combina é a que vale
    const assetsIndex = firebase.hosting.headers.findIndex((r) => r.source === '/assets/**')
    expect(assetsIndex).toBeGreaterThan(firebase.hosting.headers.findIndex((r) => r.source === '**'))
    expect(toMap(firebase.hosting.headers[assetsIndex]).get('Cache-Control')).toBe(vercelAssets.get('Cache-Control'))
    for (const source of ['/sw.js', '/manifest.webmanifest']) {
      expect(toMap(firebase.hosting.headers.find((r) => r.source === source)), source).toEqual(toMap(vercel.headers.find((r) => r.source === source)))
    }
  })

  it('rotas do app caem no index.html (SPA), servido da pasta do build', () => {
    expect(firebase.hosting.public).toBe('dist')
    expect(firebase.hosting.rewrites).toEqual([{ source: '**', destination: '/index.html' }])
  })
})
