
import './utils/patchUnloadListener'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { initKaraokeErrorMonitor } from './services/errorMonitor.ts'

initKaraokeErrorMonitor();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
)
