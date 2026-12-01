import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import EnvCheck from './shared/components/EnvCheck'
import ErrorBoundary from './shared/components/ErrorBoundary'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary pagina={false}>
      <EnvCheck>
        <App />
      </EnvCheck>
    </ErrorBoundary>
  </React.StrictMode>
)

// Aplicație instalabilă: service worker doar în producție, nu blochează pornirea dacă eșuează
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}

// Dacă aplicația a pornit normal, permite o nouă reîncărcare automată la următorul deploy
window.addEventListener('load', () => { setTimeout(() => { try { sessionStorage.removeItem('rentis_reload_chunk') } catch { /* ignorat */ } }, 10000) })
