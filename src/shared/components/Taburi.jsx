import { useEffect, useRef, useState } from 'react'

// Meniu de secțiuni al unei pagini. Pe telefon: o listă cascadă (se deschide sub butonul cu secțiunea curentă), fără derulare pe orizontală.
// Pe calculator: bara de tab-uri obișnuită.
// taburi = [{ key, label, icon, extra }], extra = element afișat după etichetă (ex. un număr).
const useMobil = () => {
  const [mobil, setMobil] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 768)
  useEffect(() => {
    const h = () => setMobil(window.innerWidth <= 768)
    window.addEventListener('resize', h)
    return () => window.removeEventListener('resize', h)
  }, [])
  return mobil
}

export default function Taburi({ taburi, activ, onSchimba, style }) {
  const mobil = useMobil()
  const [deschis, setDeschis] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!deschis) return
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setDeschis(false) }
    document.addEventListener('mousedown', h); document.addEventListener('touchstart', h)
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('touchstart', h) }
  }, [deschis])
  const curent = taburi.find((t) => t.key === activ) || taburi[0]
  const continut = (t) => (<>{t.icon && <i className={`ti ${t.icon}`} style={{ fontSize: 17 }} />}<span style={{ flex: 1, textAlign: 'left' }}>{t.label}{t.sub && <small style={{ display: 'block', fontSize: 11, fontWeight: 400, opacity: .75 }}>{t.sub}</small>}</span>{t.extra}</>)

  if (mobil) {
    return (
      <div ref={ref} style={{ position: 'relative', marginBottom: 16, ...style }}>
        <button onClick={() => setDeschis((d) => !d)} aria-expanded={deschis}
          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', background: '#fff', border: '1px solid var(--border)', borderLeft: '4px solid var(--gold, #B8985A)', borderRadius: 10, fontSize: 15, fontWeight: 600, color: 'var(--blue)', fontFamily: 'inherit', cursor: 'pointer' }}>
          {continut(curent)}
          <i className={`ti ${deschis ? 'ti-chevron-up' : 'ti-chevron-down'}`} style={{ color: 'var(--slate)' }} />
        </button>
        {deschis && (
          <div style={{ position: 'absolute', zIndex: 30, left: 0, right: 0, top: 'calc(100% + 4px)', background: '#fff', border: '1px solid var(--border)', borderRadius: 10, boxShadow: '0 8px 24px rgba(20,33,61,.15)', overflow: 'hidden' }}>
            {taburi.map((t) => (
              <button key={t.key} onClick={() => { setDeschis(false); onSchimba(t.key) }}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '13px 14px', border: 'none', borderBottom: '1px solid var(--border)', background: t.key === curent.key ? 'var(--blue-light, #E4E8F2)' : '#fff', color: t.key === curent.key ? 'var(--blue)' : 'var(--ink, #222)', fontWeight: t.key === curent.key ? 700 : 500, fontSize: 15, fontFamily: 'inherit', cursor: 'pointer' }}>
                {continut(t)}
                {t.key === curent.key && <i className="ti ti-check" />}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', gap: 2, borderBottom: '1px solid var(--border)', marginBottom: 20, flexWrap: 'wrap', ...style }}>
      {taburi.map((t) => (
        <button key={t.key} onClick={() => onSchimba(t.key)}
          style={{ padding: '9px 20px', fontSize: 13, fontWeight: t.key === curent.key ? 700 : 500, border: 'none', background: 'none', cursor: 'pointer', marginBottom: -1, display: 'flex', alignItems: 'center', gap: 6, fontFamily: 'inherit',
            borderBottom: `2px solid ${t.key === curent.key ? 'var(--blue)' : 'transparent'}`, color: t.key === curent.key ? 'var(--blue)' : 'var(--slate)' }}>
          {continut(t)}
        </button>
      ))}
    </div>
  )
}
