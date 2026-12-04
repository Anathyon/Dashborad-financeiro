import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { ConfigError } from './components/ConfigError.tsx'
import { missingFirebaseEnv } from './lib/env.ts'

const root = createRoot(document.getElementById('root')!)
const missing = missingFirebaseEnv()

if (missing.length > 0) {
  // O App (e o Firebase) só é importado se a configuração estiver completa:
  // getAuth() lança erro na importação quando a API key está vazia.
  root.render(<StrictMode><ConfigError missing={missing} /></StrictMode>)
} else {
  import('./App.tsx').then(({ default: App }) => root.render(<StrictMode><App /></StrictMode>))
}
