import { useEffect, useMemo, useState } from 'react'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { getFacturiUtilitati, updateFacturaUtilitati, getFacturariPeStatus, updateFacturareLuna, logAudit } from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import {
  citesteText, parseCsv, detecteazaAntet, tranzactiiDinCsv, arataCaMt940, tranzactiiDinMt940,
  candidatiPentru, alegeImplicit, ROLURI_ETICHETE,
} from '../services/extrasBanca'

const fmt = (n) => Number(n || 0).toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const zi = (d) => d ? d.split('-').reverse().join('.') : '—'

// Import de extras de cont (CSV / MT940): potrivește plățile cu facturile de utilități neplătite și încasările cu chiriile emise.
export default function ExtrasBanca() {
  const toast = useToast()
  const { user } = useAuth()
  const [neplatite, setNeplatite] = useState([])   // facturi utilități de plătit
  const [neincasate, setNeincasate] = useState([]) // chirii emise, neîncasate
  const [fisier, setFisier] = useState('')
  const [rows, setRows] = useState(null)           // CSV brut
  const [antet, setAntet] = useState({ rand: 0, map: {} })
  const [tx, setTx] = useState([])
  const [alegeri, setAlegeri] = useState({})       // index tranzacție → id factură
  const [bifat, setBifat] = useState({})
  const [doarPotrivite, setDoarPotrivite] = useState(false)
  const [busy, setBusy] = useState(false)

  const incarcaFacturi = async () => {
    try {
      const [u, c] = await Promise.all([getFacturiUtilitati().catch(() => []), getFacturariPeStatus('emis').catch(() => [])])
      setNeplatite(u.filter(f => Number(f.totalCuTva) > 0 && !f.plata).map(f => ({
        id: f.id, tip: 'out', suma: Number(f.totalCuTva), nr: f.nrFactura, cod: f.codClient, nume: f.furnizor,
        eticheta: `${f.furnizor || '—'} · ${f.serie || ''} ${f.nrFactura || ''}`.trim(), imobilId: f.imobilId,
      })))
      setNeincasate(c.filter(f => Number(f.total) > 0).map(f => ({
        id: f.id, tip: 'in', suma: Number(f.total), nr: f.numar, cod: f.contractNr, nume: f.clientNume,
        eticheta: `${f.clientNume || '—'} · ${f.serie || ''} ${f.numar || f.contractNr || ''}`.trim(), imobilId: f.imobilId, luna: f.luna,
      })))
    } catch (e) { toast(mesajEroare(e, 'Încărcare facturi'), 'error') }
  }
  useEffect(() => { incarcaFacturi() }, [])

  const citeste = async (file) => {
    if (!file) return
    try {
      const text = await citesteText(file)
      setFisier(file.name); setBifat({})
      if (arataCaMt940(text)) { setRows(null); setTx(tranzactiiDinMt940(text)); return }
      const r = parseCsv(text)
      const a = detecteazaAntet(r)
      setRows(r); setAntet(a); setTx(tranzactiiDinCsv(r, a.rand, a.map))
    } catch (e) { toast(mesajEroare(e, 'Fișierul nu a putut fi citit'), 'error') }
  }
  const schimbaMapare = (rol, val) => {
    const map = { ...antet.map }
    if (val === '') delete map[rol]; else map[rol] = Number(val)
    setAntet({ ...antet, map }); setTx(tranzactiiDinCsv(rows, antet.rand, map))
  }

  // candidați pentru fiecare tranzacție + alegerea implicită
  const candidati = useMemo(() => tx.map(t => candidatiPentru(t, t.suma < 0 ? neplatite : neincasate)), [tx, neplatite, neincasate])
  useEffect(() => {
    const a = {}, b = {}
    candidati.forEach((c, i) => { const id = alegeImplicit(c); if (id) { a[i] = id; b[i] = true } })
    setAlegeri(a); setBifat(b)
  }, [candidati])

  // aceeași factură nu poate fi alocată de două ori
  const dubluri = useMemo(() => {
    const vazut = new Map(), d = new Set()
    Object.entries(alegeri).forEach(([i, id]) => { if (!id || !bifat[i]) return; if (vazut.has(id)) { d.add(Number(i)); d.add(vazut.get(id)) } else vazut.set(id, Number(i)) })
    return d
  }, [alegeri, bifat])
  const deAplicat = Object.keys(bifat).filter(i => bifat[i] && alegeri[i] && !dubluri.has(Number(i))).map(Number)

  const aplica = async () => {
    setBusy(true); let ok = 0, erori = 0
    for (const i of deAplicat) {
      const t = tx[i], f = (t.suma < 0 ? neplatite : neincasate).find(x => x.id === alegeri[i])
      if (!f) continue
      try {
        if (t.suma < 0) {
          await updateFacturaUtilitati(f.id, { plata: { data: t.data, metoda: 'transfer', platitor: { id: '', nume: '', card: '' }, referinta: `Extras cont: ${t.descriere}`.slice(0, 120), dovada: null, de: user?.uid || '', la: new Date().toISOString() } })
        } else {
          await updateFacturareLuna(f.id, { status: 'incasat', dataIncasare: t.data })
          logAudit({ actiune: 'incasare', tip: 'facturare', id: f.id, imobilId: f.imobilId, rezumat: `Încasat din extras: ${f.eticheta}, ${fmt(f.suma)} RON` })
        }
        ok++
      } catch (e) { erori++; console.warn(e) }
    }
    toast(`${ok} potriviri aplicate${erori ? `, ${erori} eșuate` : ''}.`, erori ? 'error' : undefined)
    setBusy(false); setBifat({}); await incarcaFacturi()
  }

  const vizibile = tx.map((t, i) => i).filter(i => !doarPotrivite || candidati[i].length)
  const nrPotrivite = tx.filter((_, i) => candidati[i].length).length
  const th = { textAlign: 'left', whiteSpace: 'nowrap' }

  return (
    <>
      <Topbar title="Import extras de cont" subtitle="Marchează automat facturile plătite și chiriile încasate" />
      <div className="content">
        <div className="card" style={{ padding: 16, marginBottom: 16 }}>
          <div className="alert alert-info" style={{ marginBottom: 12 }}>
            <i className="ti ti-info-circle" />
            <span>Descarcă extrasul din aplicația băncii (<strong>CSV</strong> sau <strong>MT940</strong>) și încarcă-l aici. Potrivirea se face după sumă exactă, apoi după număr factură, cod client sau nume în descriere.
              Nu se salvează nimic până nu apeși „Aplică”. Tranzacțiile deja potrivite dispar la reimport, pentru că facturile sunt marcate.</span>
          </div>
          <input type="file" accept=".csv,.txt,.sta,.mt940,.tsv" onChange={e => citeste(e.target.files?.[0])} />
          {fisier && <span style={{ marginLeft: 10, fontSize: 13, color: 'var(--slate)' }}>{fisier} · {tx.length} tranzacții · {nrPotrivite} cu posibile potriviri</span>}
        </div>

        {rows && (
          <details className="card" style={{ padding: 14, marginBottom: 16 }} open={tx.length === 0}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Coloane recunoscute {tx.length === 0 && <span style={{ color: 'var(--red)' }}>— alege coloanele pentru dată și sumă</span>}</summary>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
              {Object.entries(ROLURI_ETICHETE).map(([rol, et]) => (
                <label key={rol} style={{ fontSize: 12 }}>{et}<br />
                  <select value={antet.map[rol] ?? ''} onChange={e => schimbaMapare(rol, e.target.value)}>
                    <option value="">— niciuna —</option>
                    {(rows[antet.rand] || []).map((h, j) => <option key={j} value={j}>{h || `coloana ${j + 1}`}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </details>
        )}

        {tx.length > 0 && (
          <div className="card" style={{ overflowX: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, flexWrap: 'wrap' }}>
              <label style={{ fontSize: 13 }}><input type="checkbox" checked={doarPotrivite} onChange={e => setDoarPotrivite(e.target.checked)} /> Doar cu potriviri</label>
              <span style={{ flex: 1 }} />
              {dubluri.size > 0 && <span style={{ color: 'var(--red)', fontSize: 13 }}>Aceeași factură e aleasă de mai multe ori — nu se aplică.</span>}
              <button className="btn btn-primary" disabled={!deAplicat.length || busy} onClick={aplica}><i className="ti ti-check" /> {busy ? 'Se aplică…' : `Aplică (${deAplicat.length})`}</button>
            </div>
            <table className="tabel-carduri">
              <thead><tr><th></th><th style={th}>Data</th><th style={th}>Descriere</th><th style={{ textAlign: 'right' }}>Sumă</th><th style={th}>Potrivire</th></tr></thead>
              <tbody>
                {vizibile.map(i => {
                  const t = tx[i], c = candidati[i]
                  return (
                    <tr key={i}>
                      <td><input type="checkbox" checked={!!bifat[i] && !!alegeri[i]} disabled={!alegeri[i]} onChange={e => setBifat(b => ({ ...b, [i]: e.target.checked }))} /></td>
                      <td style={{ whiteSpace: 'nowrap' }}>{zi(t.data)}</td>
                      <td style={{ fontSize: 13 }}>{t.contraparte && <strong>{t.contraparte} · </strong>}{t.descriere.slice(0, 140)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: t.suma < 0 ? 'var(--red)' : 'var(--green, #1a7f4b)', whiteSpace: 'nowrap' }}>{fmt(t.suma)}</td>
                      <td>
                        {c.length === 0 ? <span style={{ color: 'var(--slate)', fontSize: 12 }}>fără potrivire</span> : (
                          <select value={alegeri[i] || ''} style={dubluri.has(i) ? { borderColor: 'var(--red)' } : undefined}
                            onChange={e => { setAlegeri(a => ({ ...a, [i]: e.target.value })); setBifat(b => ({ ...b, [i]: !!e.target.value })) }}>
                            <option value="">— nu aplica —</option>
                            {c.map(f => <option key={f.id} value={f.id}>{f.eticheta}{f.scor >= 2 ? ' ✓' : ''}</option>)}
                          </select>
                        )}
                        {c.length > 0 && <div style={{ fontSize: 11, color: 'var(--slate)' }}>{t.suma < 0 ? 'factură de plată' : 'chirie de încasat'}</div>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
