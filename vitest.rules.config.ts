import { defineConfig } from 'vitest/config'

// Testes das regras do Firestore: exigem o emulador (npm run test:rules).
export default defineConfig({ test: { include: ['rules-tests/**/*.test.ts'], globals: true, environment: 'node', testTimeout: 20000 } })
