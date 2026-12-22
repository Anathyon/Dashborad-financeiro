import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { ConfigError } from './components/ConfigError.tsx'
import { missingFirebaseEnv } from './lib/env.ts'
import { captureInstallPrompt, registerServiceWorker } from './lib/pwa.ts'
import { initTelemetry } from './lib/telemetry.ts'
import { initA11y } from './lib/a11y.ts'
import { initTheme } from './lib/theme.ts'
import { migrateLegacyStorage } from './lib/legacyStorage.ts'

migrateLegacyStorage()
initTelemetry()
initTheme()
initA11y()
captureInstallPrompt()
registerServiceWorker()

const root = createRoot(document.getElementById('root')!)
const missing = missingFirebaseEnv()

if (missing.length > 0) {
  // O App (e o Firebase) só é importado se a configuração estiver completa:
  // getAuth() lança erro na importação quando a API key está vazia.
  root.render(<StrictMode><ConfigError missing={missing} /></StrictMode>)
} else {
  // O App Check (quando configurado) é ligado antes de o App montar e fazer o primeiro acesso ao Firestore.
  const appCheckReady = Promise.all([import('./lib/firebase.ts'), import('./lib/appCheck.ts')])
    .then(([{ app }, { initAppCheck }]) => initAppCheck(app))
    .catch((error: unknown) => console.error('[app-check] não foi possível ativar:', error))
  Promise.all([import('./App.tsx'), appCheckReady]).then(([{ default: App }]) => root.render(<StrictMode><App /></StrictMode>))
}
