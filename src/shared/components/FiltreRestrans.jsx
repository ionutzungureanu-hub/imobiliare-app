import { useEffect, useState } from 'react'

// Pe telefon filtrele secundare stau sub butonul „Filtre (n)”; pe calculator se afișează ca înainte.
// Se pune în interiorul rândului de filtre (flex): <FiltreRestrans nr={…} onReset={…}> …select-uri… </FiltreRestrans>
function useMobil() {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 768)
  useEffect(() => { const h = () => setM(window.innerWidth <= 768); window.addEventListener('resize', h); return () => window.removeEventListener('resize', h) }, [])
  return m
}

export default function FiltreRestrans({ nr = 0, onReset, children }) {
  const mobil = useMobil()
  const [deschis, setDeschis] = useState(false)
  if (!mobil) return <>{children}</>
  return (
    <>
      <button className="btn btn-ghost btn-sm" onClick={() => setDeschis(v => !v)} aria-expanded={deschis}>
        <i className="ti ti-filter" /> Filtre{nr > 0 ? ` (${nr})` : ''} <i className={`ti ti-chevron-${deschis ? 'up' : 'down'}`} />
      </button>
      {nr > 0 && onReset && <button className="btn btn-ghost btn-sm" onClick={onReset}>Șterge filtrele</button>}
      {deschis && <div style={{ flexBasis: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>{children}</div>}
    </>
  )
}
