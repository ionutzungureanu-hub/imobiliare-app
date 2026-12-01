import { Component } from 'react'

// După un deploy nou, fișierele vechi dispar de pe server: pagina încearcă să încarce o parte inexistentă.
// Reîncărcăm automat, o singură dată, ca utilizatorul să primească versiunea nouă.
const ESTE_CHUNK = (m) => /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i.test(String(m || ''))

// Prinde erorile de randare ale unei pagini, ca restul aplicației (meniul) să rămână utilizabil.
export default class ErrorBoundary extends Component {
  state = { eroare: null, detalii: false }

  static getDerivedStateFromError(eroare) { return { eroare } }

  componentDidCatch(eroare, info) {
    console.error('ErrorBoundary:', eroare, info?.componentStack)
    if (ESTE_CHUNK(eroare?.message)) {
      try {
        if (!sessionStorage.getItem('rentis_reload_chunk')) {
          sessionStorage.setItem('rentis_reload_chunk', '1')
          window.location.reload()
        }
      } catch { /* sessionStorage indisponibil: rămâne ecranul de eroare */ }
    }
  }

  render() {
    const { eroare, detalii } = this.state
    if (!eroare) return this.props.children
    const pagina = this.props.pagina !== false
    return (
      <div className="content" style={{ paddingTop: 70, textAlign: 'center', color: 'var(--slate)', minHeight: pagina ? undefined : '100vh', background: pagina ? undefined : 'var(--bg)' }}>
        <i className="ti ti-alert-triangle" style={{ fontSize: 44, display: 'block', marginBottom: 12, color: 'var(--gold)' }} />
        <h2 style={{ fontFamily: 'var(--serif)', color: 'var(--blue)', marginBottom: 6 }}>Ceva nu a mers bine</h2>
        <p style={{ fontSize: 14, maxWidth: 420, margin: '0 auto 18px' }}>
          {ESTE_CHUNK(eroare?.message)
            ? 'Există o versiune nouă a aplicației. Reîncarcă pagina ca să o primești.'
            : 'Pagina a întâmpinat o eroare. Datele tale nu au fost afectate.'}
        </p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>Reîncarcă pagina</button>
          {pagina && <button className="btn btn-ghost" onClick={() => { window.location.href = '/dashboard' }}>Înapoi la Dashboard</button>}
          <button className="btn btn-ghost" onClick={() => this.setState({ detalii: !detalii })}>{detalii ? 'Ascunde detaliile' : 'Detalii tehnice'}</button>
        </div>
        {detalii && (
          <pre style={{ textAlign: 'left', maxWidth: 640, margin: '16px auto 0', padding: 12, background: '#f4f4f0', borderRadius: 6, fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {String(eroare?.message || eroare)}
          </pre>
        )}
      </div>
    )
  }
}
