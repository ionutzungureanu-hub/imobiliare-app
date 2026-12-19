import { useEffect, useRef, useState } from 'react'
import { adreseaza } from '../utils/apelativ'

// Dialog de confirmare propriu, în locul confirm() din browser (arată la fel pe orice dispozitiv).
// Folosire:  if (!(await confirma('Ștergi clientul?'))) return
// Acțiunile distructive (Ștergi, Retragi, Respingi…) primesc automat buton roșu cu verbul potrivit.
let _deschide = null

const VERBE = [
  [/^Ștergi definitiv/i, 'Șterge definitiv'], [/^Ștergi/i, 'Șterge'], [/^Golești/i, 'Golește'], [/^Retragi/i, 'Retrage'],
  [/^Respingi/i, 'Respinge'], [/^Elimini/i, 'Elimină'], [/^Anulezi/i, 'Da, anulează'], [/^Regenerezi/i, 'Regenerează'],
]

export function confirma(mesaj, optiuni = {}) {
  const text = adreseaza(String(mesaj))
  if (!_deschide) return Promise.resolve(window.confirm(text))
  const brut = String(mesaj)
  const verb = VERBE.find(([re]) => re.test(brut))
  return new Promise(rezolva => _deschide({
    text,
    pericol: optiuni.pericol ?? !!verb,
    eticheta: optiuni.eticheta || (verb ? verb[1] : 'Confirmă'),
    rezolva,
  }))
}

export function ConfirmareHost() {
  const [c, setC] = useState(null)
  const anuleaza = useRef(null)

  useEffect(() => {
    _deschide = (x) => setC(x)
    return () => { _deschide = null }
  }, [])

  const inchide = (val) => { c?.rezolva(val); setC(null) }

  useEffect(() => {
    if (!c) return
    anuleaza.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); inchide(false) } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  if (!c) return null
  const linii = c.text.split('\n')
  return (
    <div className="modal-overlay" style={{ zIndex: 400 }} onClick={e => e.target === e.currentTarget && inchide(false)}>
      <div className="modal-box" role="alertdialog" aria-modal="true" aria-label="Confirmare" style={{ width: 420 }}>
        <div className="modal-body" style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          <i className={`ti ${c.pericol ? 'ti-alert-triangle' : 'ti-help-circle'}`}
            style={{ fontSize: 26, color: c.pericol ? '#C0392B' : 'var(--blue)', flexShrink: 0 }} />
          <div style={{ fontSize: 14, lineHeight: 1.5 }}>
            {linii.map((l, i) => <div key={i}>{l}</div>)}
          </div>
        </div>
        <div className="modal-footer">
          <button ref={anuleaza} className="btn btn-ghost" onClick={() => inchide(false)}>Renunț</button>
          <button className={`btn ${c.pericol ? 'btn-danger' : 'btn-primary'}`} onClick={() => inchide(true)}>{c.eticheta}</button>
        </div>
      </div>
    </div>
  )
}
