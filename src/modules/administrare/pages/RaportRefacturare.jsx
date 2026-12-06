import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useToast } from '../../../shared/components/Toast'
import { useImobile } from '../../../shared/hooks/useImobile'
import { getFacturiUtilitati, getLocuriConsum, getFiseToate, getFacturariPeStatus } from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import { SceletTabel } from '../../../shared/components/Schelet'
import { facturiAsteptate } from '../services/facturiLipsa'

const LUNI = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie']
const nr = (v) => (Number(v) || 0).toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const nrDin = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0 }
const esteCorectie = (f) => f.tipFactura === 'regularizare' || f.tipFactura === 'storno'
const zi = (iso) => (iso ? iso.split('-').reverse().join('.') : '–')
const azi = () => new Date().toISOString().slice(0, 10)

// Plătit furnizorilor față de refacturat chiriașilor, pe imobil și lună. „Luna” = luna în care au sosit facturile,
// aceeași ca în Registrul lunar. Chiria nu intră în comparație; cheltuielile de asociație apar separat.
export default function RaportRefacturare() {
  const toast = useToast()
  const navigate = useNavigate()
  const { imobile } = useImobile()
  const [facturi, setFacturi] = useState([])
  const [locuri, setLocuri] = useState([])
  const [fise, setFise] = useState([])
  const [neincasate, setNeincasate] = useState([])
  const [loading, setLoading] = useState(true)
  const [an, setAn] = useState(new Date().getFullYear())
  const [fImobil, setFImobil] = useState('')

  useEffect(() => {
    (async () => {
      setLoading(true)
      try {
        const [f, l, fi] = await Promise.all([getFacturiUtilitati(), getLocuriConsum(), getFiseToate()])
        setFacturi(f); setLocuri(l); setFise(fi)
      } catch (e) { toast(mesajEroare(e, 'Încărcare raport'), 'error') }
      getFacturariPeStatus('emis').then(setNeincasate).catch(() => setNeincasate([]))
      setLoading(false)
    })()
  }, [imobile.length])

  const inSel = (id) => !fImobil || id === fImobil
  const luni = useMemo(() => {
    const m = Array.from({ length: 12 }, () => ({ platit: 0, refact: 0, asoc: 0, fise: 0, gata: 0, facturi: 0 }))
    for (const f of facturi) {
      if (!f.imobilId || !inSel(f.imobilId)) continue
      const l = String(f.dataEmitere || '')
      if (!l.startsWith(`${an}-`)) continue
      const c = m[Number(l.slice(5, 7)) - 1]; if (!c) continue
      c.platit += Number(f.totalCuTva) || 0; c.facturi++
    }
    for (const x of fise) {
      if (!x.imobilId || !inSel(x.imobilId) || !String(x.luna || '').startsWith(`${an}-`)) continue
      const c = m[Number(String(x.luna).slice(5, 7)) - 1]; if (!c) continue
      c.fise++; if (x.stare === 'trimisa') c.gata++
      for (const r of x.randuri || []) {
        if (r.tip === 'chirie') continue
        if (r.tip === 'asociatie') c.asoc += nrDin(r.suma)
        else c.refact += nrDin(r.suma)
      }
    }
    return m
  }, [facturi, fise, an, fImobil])
  const tot = luni.reduce((t, c) => ({ platit: t.platit + c.platit, refact: t.refact + c.refact, asoc: t.asoc + c.asoc }), { platit: 0, refact: 0, asoc: 0 })

  const lipsa = useMemo(() => facturiAsteptate(facturi, locuri).filter((x) => inSel(x.loc.imobilId)), [facturi, locuri, fImobil])
  const restante = neincasate.filter((f) => f.dataScadenta && f.dataScadenta < azi() && inSel(f.imobilId || fImobil))
  const numeIm = (id) => imobile.find((i) => i.id === id)?.nume || ''
  const dif = (c) => c.refact - c.platit
  const culoareDif = (v) => (Math.abs(v) < 0.005 ? 'var(--slate)' : v < 0 ? '#9B2C2C' : '#2e7d32')

  if (loading) return <SceletTabel />
  return (
    <>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <select value={fImobil} onChange={(e) => setFImobil(e.target.value)}>
          <option value="">Toate imobilele</option>
          {imobile.map((i) => <option key={i.id} value={i.id}>{i.nume}</option>)}
        </select>
        <select value={an} onChange={(e) => setAn(Number(e.target.value))}>
          {[0, 1, 2].map((d) => { const y = new Date().getFullYear() - d; return <option key={y} value={y}>{y}</option> })}
        </select>
      </div>

      {(lipsa.length > 0 || restante.length > 0) && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="card-header"><div className="card-title">Necesită atenție</div></div>
          {lipsa.map((x) => (
            <div key={x.loc.id} onClick={() => navigate('/facturi-utilitati')} style={{ padding: '10px 14px', borderTop: '1px solid var(--border)', fontSize: 13, cursor: 'pointer' }}>
              <i className="ti ti-mail-off" style={{ color: 'var(--amber)', marginRight: 8 }} />
              Factură neprimită: <strong>{x.loc.furnizor || 'furnizor'}</strong> · {numeIm(x.loc.imobilId)} · {x.loc.codLocConsum || x.loc.pod || x.loc.codClient}
              <span style={{ color: 'var(--slate)' }}> — ultima {zi(x.ultima)}, așteptată în jurul {zi(x.asteptata)} ({x.zileIntarziere} zile întârziere)</span>
            </div>
          ))}
          {restante.length > 0 && (
            <div onClick={() => navigate('/facturi?tab=incasari')} style={{ padding: '10px 14px', borderTop: '1px solid var(--border)', fontSize: 13, cursor: 'pointer' }}>
              <i className="ti ti-cash-off" style={{ color: '#9B2C2C', marginRight: 8 }} />
              <strong>{restante.length}</strong> facturi restante (scadență depășită), în total <strong>{nr(restante.reduce((s, f) => s + (Number(f.total) || 0), 0))} lei</strong>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <div className="card-header"><div className="card-title">Plătit furnizorilor și refacturat chiriașilor — {an}</div></div>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr>
              <th>Luna</th><th style={{ textAlign: 'right' }}>Plătit furnizori</th><th style={{ textAlign: 'right' }}>Refacturat utilități</th>
              <th style={{ textAlign: 'right' }}>Diferență</th><th style={{ textAlign: 'right' }}>Cheltuieli asociație</th><th style={{ textAlign: 'center' }}>Fișe trimise</th>
            </tr></thead>
            <tbody>
              {luni.map((c, i) => (c.facturi || c.fise) ? (
                <tr key={i}>
                  <td style={{ fontWeight: 600 }}>{LUNI[i]}</td>
                  <td style={{ textAlign: 'right' }}>{nr(c.platit)}</td>
                  <td style={{ textAlign: 'right' }}>{nr(c.refact)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: culoareDif(dif(c)) }}>{nr(dif(c))}</td>
                  <td style={{ textAlign: 'right' }}>{c.asoc ? nr(c.asoc) : '–'}</td>
                  <td style={{ textAlign: 'center', fontSize: 13 }}>{c.fise ? `${c.gata}/${c.fise}` : '–'}</td>
                </tr>
              ) : null)}
              <tr style={{ borderTop: '2px solid var(--border)', fontWeight: 700 }}>
                <td>Total {an}</td>
                <td style={{ textAlign: 'right' }}>{nr(tot.platit)}</td><td style={{ textAlign: 'right' }}>{nr(tot.refact)}</td>
                <td style={{ textAlign: 'right', color: culoareDif(tot.refact - tot.platit) }}>{nr(tot.refact - tot.platit)}</td>
                <td style={{ textAlign: 'right' }}>{tot.asoc ? nr(tot.asoc) : '–'}</td><td />
              </tr>
            </tbody>
          </table>
        </div>
        <div style={{ padding: '10px 14px', fontSize: 12, color: 'var(--slate)' }}>
          Valorile sunt în lei, cu TVA. „Plătit” = facturile de utilități primite în luna respectivă (inclusiv regularizări). „Refacturat” = rândurile din Registrul lunar, fără chirie și fără cheltuielile de asociație. Diferența negativă înseamnă că ai plătit mai mult decât ai refacturat, de exemplu pentru că fișa lunii nu e completată.
        </div>
      </div>
    </>
  )
}
