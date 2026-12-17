import { defineConfig } from 'vitest/config'

// Testes das regras do Firestore: exigem o emulador (npm run test:rules). O alias "@" permite importar os
// mesmos schemas que os formulários usam (src/features/*/schema.ts), que por sua vez importam de "@/lib".
export default defineConfig({
  resolve: { alias: { '@': import.meta.dirname + '/src' } },
  test: { include: ['rules-tests/**/*.test.ts'], globals: true, environment: 'node', testTimeout: 20000 },
})
