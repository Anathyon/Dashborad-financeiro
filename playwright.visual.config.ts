import { defineConfig } from '@playwright/test'
import base from './playwright.config'

/**
 * Regressão visual (npm run test:visual): os mesmos emuladores e servidor dos testes e2e, só com os testes de e2e/visual.
 * As capturas dependem do sistema operacional (fontes), por isso ficam numa pasta por plataforma e não rodam no CI.
 */
export default defineConfig({
  ...base,
  testDir: 'e2e/visual',
  testIgnore: [],
  snapshotPathTemplate: '{testDir}/__screenshots__/{platform}/{arg}{ext}',
  expect: { ...base.expect, toHaveScreenshot: { maxDiffPixelRatio: 0.01 } },
})
