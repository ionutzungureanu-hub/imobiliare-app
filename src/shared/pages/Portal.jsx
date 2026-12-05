import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getPortalPublic, saveIndexPrimit } from '../firebase/firestore'

export default function Portal() {
  const { token }     = useParams()
  const [portal,      setPortal]      = useState(null)
  const [contoare,    setContoare]    = useState([])
  const [ultimeCitiri,setUltimeCitiri]= useState({}) // contorId → ultima citire
  const [valori,      setValori]      = useState({})  // contorId → index introdus
  const [loading,     setLoading]     = useState(true)
  const [sending,     setSending]     = useState(false)
  const [trimis,      setTrimis]      = useState(false)
  const [error,       setError]       = useState('')

  useEffect(() => {
    if (!token) { setError('Link invalid.'); setLoading(false); return }
    getPortalPublic(token).then(async p => {
      if (!p || p.activ === false) { setError('Acest link nu este valid sau a fost dezactivat.'); setLoading(false); return }
      if (p.valabilPanaTs?.seconds && p.valabilPanaTs.seconds * 1000 < Date.now()) {
        setError('Acest link nu mai este valabil (contractul a expirat). Contactați administratorul.'); setLoading(false); return
      }
      setPortal(p)
      // Contoarele și ultimele indexuri vin din „instantaneul” salvat în portal (nu citim direct din baza de date)
      const active = (p.contoare || []).filter(c => (p.utilitatiActive?.includes(c.denumire || c.tip) ?? true))
      setContoare(active)
      const map = {}
      for (const c of active) if (c.ultimIndex != null) map[c.id] = { index: c.ultimIndex, data: c.ultimaData }
      setUltimeCitiri(map)
      setLoading(false)
    }).catch(() => { setError('Eroare la încărcarea portalului.'); setLoading(false) })
  }, [token])

  // ── Trimitere ────────────────────────────────────────────────
  const handleTrimite = async () => {
    const completate = contoare.filter(c => valori[c.id] !== undefined && valori[c.id] !== '')
    if (completate.length === 0) { setError('Introduceți cel puțin un index.'); return }
    setSending(true); setError('')
    try {
      for (const c of completate) {
        const ultima = ultimeCitiri[c.id]
        const indexNou = Number(valori[c.id])
        const consum = ultima?.index != null ? Math.max(0, indexNou - Number(ultima.index)) : null
        await saveIndexPrimit({
          token,
          spatiuId:  portal.spatiuId,
          imobilId:  portal.imobilId,
          contorId:  c.id,
          tip:       c.denumire || c.tip,
          um:        c.um,
          indexNou,
          indexPrecedent: ultima?.index ?? null,
          consum,
          status:    'asteptare',
        })
      }
      setTrimis(true)
    } catch { setError('Eroare la trimitere. Încearcă din nou.') }
    finally { setSending(false) }
  }

  const iconForTip = (tip) => {
    if (!tip) return '📊'
    if (tip.includes('Energie')) return '⚡'
    if (tip.includes('Apă rece')) return '💧'
    if (tip.includes('Apă caldă')) return '🌡️'
    if (tip.includes('Gaze')) return '🔥'
    if (tip.includes('Internet')) return '📶'
    return '📊'
  }

  // ── Loading / Error ───────────────────────────────────────────
  if (loading) return (
    <div style={styles.center}>
      <div style={styles.spinner} />
      <p style={{ color: '#6B6B70', marginTop: 16 }}>Se încarcă...</p>
    </div>
  )

  if (error && !portal) return (
    <div style={styles.center}>
      <div style={{ fontSize: 48 }}>⚠️</div>
      <h2 style={{ color: '#B24A4A', margin: '12px 0 8px' }}>Link invalid</h2>
      <p style={{ color: '#6B6B70' }}>{error}</p>
    </div>
  )

  // ── Confirmare trimitere ───────────────────────────────────────
  if (trimis) return (
    <div style={styles.center}>
      <div style={{ fontSize: 64 }}>✅</div>
      <h2 style={{ color: '#14213D', margin: '16px 0 8px' }}>Indexuri trimise!</h2>
      <p style={{ color: '#6B6B70', textAlign: 'center', maxWidth: 300 }}>
        Indexurile au fost transmise cu succes și vor fi verificate.
        <br /><br />
        Dacă ați greșit, puteți retrimite folosind același link.
      </p>
      <button style={styles.btnSecondary} onClick={() => setTrimis(false)}>
        Corectează și retrimite
      </button>
    </div>
  )

  return (
    <div style={styles.page}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.logo}>
          <img src="/logo-rentis-mark.png" alt="Rentis" style={{ height: 40, width: 'auto' }} />
        </div>
        <h1 style={styles.titlu}>{portal?.titlu || 'Citire contoare'}</h1>
        <p style={styles.adresare}>Vă rugăm să introduceți indexurile contoarelor dvs.:</p>
      </div>

      {/* Contoare */}
      <div style={styles.content}>
        {contoare.length === 0 ? (
          <div style={{ textAlign: 'center', color: '#6B6B70', padding: 32 }}>
            Niciun contor configurat pentru acest spațiu.
          </div>
        ) : contoare.map(c => {
          const numeContor = c.denumire || c.tip || 'Contor fără nume'
          const ultima   = ultimeCitiri[c.id]
          const valoare  = valori[c.id]

          return (
            <div key={c.id} style={styles.card}>
              {/* Header utilitate */}
              <div style={styles.cardHeader}>
                <span style={{ fontSize: 24 }}>{iconForTip(numeContor)}</span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 16, color: '#1B1B1F' }}>{numeContor}</div>
                  {ultima && (
                    <div style={{ fontSize: 13, color: '#6B6B70' }}>
                      Index anterior: <strong>{ultima.index} {c.um}</strong>
                      {ultima.data && ` (${ultima.data})`}
                    </div>
                  )}
                </div>
              </div>

              {/* Input index */}
              <div style={{ marginBottom: 16 }}>
                <label style={styles.label}>Index nou ({c.um})</label>
                <input
                  type="number"
                  inputMode="decimal"
                  value={valoare ?? ''}
                  onChange={e => setValori(v => ({ ...v, [c.id]: e.target.value }))}
                  placeholder={ultima ? `ex. ${Number(ultima.index) + 50}` : '0'}
                  style={styles.input}
                />
                {valoare && ultima?.index != null && (
                  <div style={styles.consumPreview}>
                    Consum calculat: <strong>{Math.max(0, Number(valoare) - Number(ultima.index))} {c.um}</strong>
                  </div>
                )}
              </div>
            </div>
          )
        })}

        {/* Eroare */}
        {error && (
          <div style={styles.errorBox}>{error}</div>
        )}

        {/* Buton trimitere */}
        <button
          style={{ ...styles.btnPrimary, opacity: sending ? 0.7 : 1 }}
          onClick={handleTrimite}
          disabled={sending}
        >
          {sending ? '⏳ Se trimite...' : '📤 Trimite indexurile'}
        </button>

        <p style={{ textAlign: 'center', color: '#9A978C', fontSize: 12, marginTop: 12 }}>
          Puteți retrimite oricând dacă ați greșit.
        </p>
      </div>
    </div>
  )
}

// ── Stiluri inline (fără dependențe CSS) ───────────────────────
const styles = {
  page: {
    minHeight: '100vh',
    background: '#F7F5F0',
    fontFamily: "'Inter', system-ui, sans-serif",
    paddingBottom: 40,
  },
  header: {
    background: 'white',
    borderBottom: '1px solid #E8E3D8',
    padding: '20px 20px 16px',
    marginBottom: 20,
  },
  logo: {
    display: 'flex', alignItems: 'center', gap: 8,
    marginBottom: 12,
  },
  titlu: {
    fontSize: 22, fontWeight: 700, color: '#1B1B1F',
    margin: '0 0 6px', lineHeight: 1.3,
  },
  adresare: {
    fontSize: 14, color: '#4A4A50', margin: 0, lineHeight: 1.5,
  },
  content: {
    maxWidth: 480, margin: '0 auto', padding: '0 16px',
  },
  card: {
    background: 'white', borderRadius: 12,
    border: '1px solid #E8E3D8',
    padding: 20, marginBottom: 16,
    boxShadow: '0 1px 3px rgba(0,0,0,.05)',
  },
  cardHeader: {
    display: 'flex', alignItems: 'center', gap: 12,
    marginBottom: 16, paddingBottom: 14,
    borderBottom: '1px solid #F3F0E8',
  },
  inputText: {
    width: '100%', padding: '12px 14px', fontSize: 16,
    border: '2px solid #E8E3D8', borderRadius: 10,
    boxSizing: 'border-box', outline: 'none', fontFamily: 'inherit',
    background: 'white', color: '#1B1B1F',
  },
  label: {
    display: 'block', fontSize: 13, fontWeight: 600,
    color: '#2A2A30', marginBottom: 8,
  },
  input: {
    width: '100%', padding: '14px 16px',
    fontSize: 24, fontWeight: 700,
    border: '2px solid #E8E3D8', borderRadius: 10,
    textAlign: 'center', color: '#14213D',
    boxSizing: 'border-box', outline: 'none',
    transition: 'border-color .2s',
  },
  consumPreview: {
    marginTop: 8, padding: '6px 12px',
    background: '#E4E8F2', borderRadius: 6,
    fontSize: 13, color: '#14213D', textAlign: 'center',
  },
  btnPoza: {
    flex: 1, padding: '12px 8px',
    background: '#14213D', color: 'white',
    border: 'none', borderRadius: 10,
    fontSize: 14, fontWeight: 600,
    cursor: 'pointer',
  },
  pozaPreview: {
    width: '100%', borderRadius: 10,
    maxHeight: 220, objectFit: 'cover',
    marginBottom: 8,
  },
  ocrStatus: {
    padding: '8px 12px', background: '#F7F5F0',
    borderRadius: 8, fontSize: 13,
    color: '#2A2A30', marginBottom: 8,
    border: '1px solid #E8E3D8',
  },
  removePoza: {
    background: 'none', border: '1px solid #E0AEAA',
    color: '#B24A4A', borderRadius: 6,
    padding: '6px 12px', fontSize: 12,
    cursor: 'pointer',
  },
  btnPrimary: {
    width: '100%', padding: '16px',
    background: '#14213D', color: 'white',
    border: 'none', borderRadius: 12,
    fontSize: 18, fontWeight: 700,
    cursor: 'pointer', marginTop: 8,
  },
  btnSecondary: {
    padding: '12px 24px', background: 'white',
    color: '#14213D', border: '2px solid #14213D',
    borderRadius: 10, fontSize: 15, fontWeight: 600,
    cursor: 'pointer', marginTop: 16,
  },
  errorBox: {
    padding: '12px 16px', background: '#F8EAE8',
    border: '1px solid #E0AEAA', borderRadius: 10,
    color: '#B24A4A', fontSize: 14, marginBottom: 16,
  },
  center: {
    minHeight: '100vh', display: 'flex',
    flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', padding: 24,
    fontFamily: "'Inter', system-ui, sans-serif",
  },
  spinner: {
    width: 40, height: 40,
    border: '4px solid #E8E3D8',
    borderTop: '4px solid #14213D',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
}
