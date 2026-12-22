import { useRef, useState } from 'react'

// Rând care se poate glisa pe telefon: spre stânga = buton roșu de ștergere, spre dreapta = acțiune „Rezolvat” (verde).
// Fără onSterge/onRezolva afișează doar conținutul.
export default function RandGlisabil({ onSterge, onRezolva, eticheta = 'Șterge conversația', children }) {
  const [dx, setDx] = useState(0)
  const [deschis, setDeschis] = useState(false)
  const start = useRef(null)
  const glisat = useRef(false)
  if (!onSterge && !onRezolva) return children
  const LATIME = 96
  const min = onSterge ? -LATIME : 0, max = onRezolva ? LATIME : 0
  const poz = deschis ? -LATIME : 0
  const onStart = (e) => { const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY, orizontal: null }; glisat.current = false }
  const onMove = (e) => {
    const st = start.current; if (!st) return
    const t = e.touches[0], ddx = t.clientX - st.x, ddy = t.clientY - st.y
    if (st.orizontal === null && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) st.orizontal = Math.abs(ddx) > Math.abs(ddy)
    if (!st.orizontal) return
    glisat.current = true
    setDx(Math.max(min, Math.min(max, poz + ddx)))
  }
  const onEnd = () => {
    const st = start.current; start.current = null
    if (!st?.orizontal) return
    if (onRezolva && dx > LATIME / 2) { setDx(0); setDeschis(false); onRezolva(); return }
    setDeschis(!!onSterge && dx < -LATIME / 2); setDx(0)
  }
  const pozitie = start.current?.orizontal ? dx : poz
  return (
    <div style={{ position: 'relative', overflow: 'hidden', touchAction: 'pan-y' }}
      onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} onTouchCancel={onEnd}
      onClickCapture={(e) => { if (e.target.closest?.('[data-sterge]')) return; if (glisat.current) { e.stopPropagation(); e.preventDefault(); glisat.current = false } else if (deschis) { e.stopPropagation(); e.preventDefault(); setDeschis(false) } }}>
      {onRezolva && (
        <div aria-hidden="true" style={{ position: 'absolute', top: 0, left: 0, bottom: 0, width: LATIME, background: '#2F855A', color: '#fff', fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <i className="ti ti-check" /> Rezolvat
        </div>
      )}
      {onSterge && (
        <button data-sterge onClick={() => { setDeschis(false); onSterge() }} aria-label={eticheta}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: LATIME, background: '#C0392B', color: '#fff', border: 'none', fontWeight: 700, fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <i className="ti ti-trash" /> Șterge
        </button>
      )}
      <div style={{ position: 'relative', transform: `translateX(${pozitie}px)`, transition: start.current?.orizontal ? 'none' : 'transform .18s ease', background: '#fff' }}>{children}</div>
    </div>
  )
}
