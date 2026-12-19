import { useEffect, useMemo, useState } from 'react'
import Taburi from '../../../shared/components/Taburi'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { getEntitatiEmitente, updateFacturaUtilitati } from '../../../shared/firebase/firestore'
import { uploadDocumentFirebase } from '../services/storageService'
import { mesajEroare } from '../../../shared/utils/eroare'
import { confirma } from '../../../shared/components/Confirmare'
import FiltreRestrans from '../../../shared/components/FiltreRestrans'

const lei = (v) => (Number(v) || 0).toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const zi = (iso) => (iso ? String(iso).split('T')[0].split('-').reverse().join('.') : '–')
const azi = () => new Date().toISOString().slice(0, 10)
const zileLa = (iso) => iso ? Math.round((new Date(String(iso).slice(0, 10)) - new Date(azi())) / 86400000) : null
const FARA = 'Fără plătitor setat'

// Ecranul „De plătit” (în Furnizori): facturile neplătite, grupate pe cine plătește (firmă / PJ + card), cu marcarea plății.
// Plătitorul vine din locul de consum („Plătește cu” + card) și se poate schimba pe factură în fereastra de plată.
export default function DePlatit({ facturi, locuri, imobile, contPlata, onSchimbat }) {
  const toast = useToast()
  const { isAdmin, canWrite, user } = useAuth()
  const [vedere, setVedere] = useState('neplatite')
  const [firme, setFirme] = useState([])
  const [fFurn, setFFurn] = useState('')
  const [fPlat, setFPlat] = useState('')
  const [doarScad, setDoarScad] = useState(false)
  const [modal, setModal] = useState(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => { getEntitatiEmitente().then(setFirme).catch(() => {}) }, [])

  const numeImobil = (id) => imobile.find(i => i.id === id)?.nume || ''
  const poate = (f) => isAdmin || (!!f.imobilId && canWrite(f.imobilId))
  const platitorImplicit = (f) => {
    const l = locuri.find(x => x.id === f.locConsumId) || locuri.find(x => f.codClient && x.codClient === f.codClient && String(x.furnizor || '').toLowerCase().split(' ')[0] === String(f.furnizor || '').toLowerCase().split(' ')[0])
    return { id: l?.platitorId || '', nume: l?.platitorNume || '', card: l?.card || '' }
  }
  const platitorDe = (f) => f.platitor?.nume || f.platitor?.id ? f.platitor : platitorImplicit(f)

  const neplatite = useMemo(() => facturi.filter(f => Number(f.totalCuTva) > 0 && !f.plata), [facturi])
  const platite = useMemo(() => facturi.filter(f => f.plata).sort((a, b) => String(b.plata.data).localeCompare(String(a.plata.data))), [facturi])
  const furnizoriL = [...new Set(facturi.map(f => String(f.furnizor || '').trim()).filter(Boolean))].sort()
  const eticheta = (p) => p?.nume ? `${p.nume}${p.card ? ` · ${p.card}` : ''}` : FARA
  const platitoriL = [...new Set(facturi.map(f => eticheta(f.plata ? f.plata.platitor : platitorDe(f))))].sort()

  const filtrate = (vedere === 'neplatite' ? neplatite : platite).filter(f => {
    if (fFurn && String(f.furnizor || '').trim() !== fFurn) return false
    if (fPlat && eticheta(f.plata ? f.plata.platitor : platitorDe(f)) !== fPlat) return false
    if (vedere === 'neplatite' && doarScad) { const z = zileLa(f.scadenta); if (z === null || z > 7) return false }
    return true
  })
  const grupuri = useMemo(() => {
    const g = new Map()
    filtrate.forEach(f => { const k = eticheta(platitorDe(f)); (g.get(k) || g.set(k, []).get(k)).push(f) })
    return [...g.entries()].map(([k, l]) => ({ k, l: l.sort((a, b) => String(a.scadenta || '9').localeCompare(String(b.scadenta || '9'))), total: l.reduce((t, f) => t + (Number(f.totalCuTva) || 0), 0) }))
      .sort((a, b) => (a.k === FARA) - (b.k === FARA) || a.k.localeCompare(b.k))
  }, [filtrate])
  const totalGeneral = filtrate.reduce((t, f) => t + (Number(f.totalCuTva) || 0), 0)

  const deschide = (f) => {
    const p = platitorDe(f)
    setModal({ f, data: azi(), metoda: 'card', platitorId: p.id || '', card: p.card || '', referinta: '', fisier: null })
  }
  const salveaza = async () => {
    const { f, data, metoda, platitorId, card, referinta, fisier } = modal
    if (!data) return toast('Alege data plății.', 'error')
    const firma = firme.find(x => x.id === platitorId)
    setSaving(true)
    try {
      let dovada = null
      if (fisier) { const r = await uploadDocumentFirebase(fisier, 'documente/plati'); dovada = { url: r.url, nume: fisier.name } }
      await updateFacturaUtilitati(f.id, { plata: { data, metoda, platitor: { id: firma?.id || '', nume: firma?.nume || '', card: card.trim() }, referinta: referinta.trim(), dovada, de: user?.uid || '', la: new Date().toISOString() } })
      toast('Factura a fost marcată ca plătită.'); setModal(null); await onSchimbat()
    } catch (e) { toast(mesajEroare(e, 'Marcare plată'), 'error') }
    setSaving(false)
  }
  const anuleaza = async (f) => {
    if (!(await confirma('Anulezi marcajul de plată? Factura revine la „De plătit”.'))) return
    try { await updateFacturaUtilitati(f.id, { plata: null }); toast('Marcaj anulat.'); await onSchimbat() }
    catch (e) { toast(mesajEroare(e, 'Anulare'), 'error') }
  }
  const eticheteScad = (f) => {
    const z = zileLa(f.scadenta)
    if (z === null) return <span style={{ color: '#777' }}>–</span>
    const stil = z < 0 ? { color: '#B42318', fontWeight: 700 } : z <= 7 ? { color: '#B7791F', fontWeight: 700 } : {}
    return <span style={stil}>{zi(f.scadenta)}{z < 0 ? ` · depășită cu ${-z} z` : z <= 7 ? ` · în ${z} z` : ''}</span>
  }

  return (
    <>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <Taburi activ={vedere} onSchimba={setVedere} style={{ marginBottom: 0 }} taburi={[{ key: 'neplatite', label: `De plătit (${neplatite.length})` }, { key: 'platite', label: `Plătite (${platite.length})` }]} />
        <FiltreRestrans nr={[fFurn, fPlat, doarScad].filter(Boolean).length} onReset={() => { setFFurn(''); setFPlat(''); setDoarScad(false) }}>
        <select value={fFurn} onChange={e => setFFurn(e.target.value)}><option value="">Toți furnizorii</option>{furnizoriL.map(x => <option key={x}>{x}</option>)}</select>
        <select value={fPlat} onChange={e => setFPlat(e.target.value)}><option value="">Toți plătitorii</option>{platitoriL.map(x => <option key={x}>{x}</option>)}</select>
        {vedere === 'neplatite' && <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={doarScad} onChange={e => setDoarScad(e.target.checked)} /> Doar scadente (≤ 7 zile)</label>}
        </FiltreRestrans>
        <span style={{ marginLeft: 'auto', fontWeight: 700, color: 'var(--blue)' }}>{filtrate.length} facturi · {lei(totalGeneral)} lei</span>
      </div>

      {grupuri.length === 0 && <div className="card"><div className="empty"><i className="ti ti-circle-check" /><p>{vedere === 'neplatite' ? 'Nicio factură de plătit.' : 'Nicio plată înregistrată.'}</p></div></div>}
      {grupuri.map(g => (
        <div key={g.k} className="card" style={{ marginBottom: 14 }}>
          <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <b><i className="ti ti-credit-card" /> {g.k}</b>
            <span><b>{lei(g.total)} lei</b> · {g.l.length} {g.l.length === 1 ? 'factură' : 'facturi'}</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="tabel-carduri">
              <thead><tr><th>Furnizor</th><th>Loc / imobil</th><th>Factură</th><th>{vedere === 'neplatite' ? 'Scadență' : 'Plătită'}</th><th style={{ textAlign: 'right' }}>Total (lei)</th><th>Date plată</th><th /></tr></thead>
              <tbody>{g.l.map(f => (
                <tr key={f.id}>
                  <td data-label="Furnizor"><b>{f.furnizor || '–'}</b></td>
                  <td data-label="Loc / imobil">{f.imobilId ? numeImobil(f.imobilId) : <span className="badge badge-red">Neatribuită</span>}<div style={{ fontSize: 12, color: '#777' }}>{f.locConsum?.adresa || f.locConsum?.cod || f.locConsum?.pod || ''}</div></td>
                  <td data-label="Factură">{[f.serie, f.nrFactura].filter(Boolean).join(' ') || '–'}</td>
                  <td data-label={vedere === 'neplatite' ? 'Scadență' : 'Plătită'}>{vedere === 'neplatite' ? eticheteScad(f) : <>{zi(f.plata.data)}<div style={{ fontSize: 12, color: '#777' }}>{f.plata.metoda === 'card' ? 'card' : 'transfer'}{f.plata.referinta ? ` · ${f.plata.referinta}` : ''}</div></>}</td>
                  <td data-label="Total (lei)" style={{ textAlign: 'right' }}><b>{lei(f.totalCuTva)}</b></td>
                  <td data-label="Date plată" style={{ fontSize: 12, color: '#555' }}>
                    {f.codClient && <div>Cod client: {f.codClient}</div>}
                    {contPlata(f) && <div>Cont: {contPlata(f)}</div>}
                    {f.plata?.dovada?.url && <a href={f.plata.dovada.url} target="_blank" rel="noreferrer"><i className="ti ti-paperclip" /> Dovadă</a>}
                  </td>
                  <td data-label="" style={{ whiteSpace: 'nowrap' }}>{poate(f) && (vedere === 'neplatite'
                    ? <button className="btn btn-primary btn-sm" onClick={() => deschide(f)}><i className="ti ti-check" /> Plătită</button>
                    : <button className="btn btn-ghost btn-sm" onClick={() => anuleaza(f)}>Anulează</button>)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      ))}

      {modal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ width: 520 }}>
            <div className="modal-head"><h3>Marchează ca plătită</h3><button className="modal-close" onClick={() => setModal(null)}><i className="ti ti-x" /></button></div>
            <div className="modal-body">
              <div style={{ fontSize: 13, color: 'var(--slate)', marginBottom: 10 }}>{modal.f.furnizor} · {[modal.f.serie, modal.f.nrFactura].filter(Boolean).join(' ')} · <b>{lei(modal.f.totalCuTva)} lei</b></div>
              <div className="form-grid">
                <div className="form-group"><label>Data plății *</label><input type="date" value={modal.data} onChange={e => setModal(m => ({ ...m, data: e.target.value }))} /></div>
                <div className="form-group"><label>Metoda</label>
                  <select value={modal.metoda} onChange={e => setModal(m => ({ ...m, metoda: e.target.value }))}><option value="card">Card</option><option value="transfer">Transfer bancar</option></select></div>
                <div className="form-group"><label>Plătit de (firmă / PJ)</label>
                  <select value={modal.platitorId} onChange={e => setModal(m => ({ ...m, platitorId: e.target.value }))}><option value="">— nespecificat —</option>{firme.map(x => <option key={x.id} value={x.id}>{x.nume}</option>)}</select></div>
                <div className="form-group"><label>Card (etichetă)</label><input value={modal.card} onChange={e => setModal(m => ({ ...m, card: e.target.value }))} placeholder="ex. Revolut …1234" /></div>
                <div className="form-group full"><label>Referință (opțional)</label><input value={modal.referinta} onChange={e => setModal(m => ({ ...m, referinta: e.target.value }))} placeholder="nr. tranzacție / ordin de plată" /></div>
                <div className="form-group full"><label>Dovadă plată (opțional)</label><input type="file" accept="image/*,.pdf" onChange={e => setModal(m => ({ ...m, fisier: e.target.files[0] || null }))} /></div>
              </div>
              <div style={{ fontSize: 12, color: 'var(--slate)', marginTop: 8 }}>Nu introduce numărul complet al cardului, doar o etichetă.</div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setModal(null)}>Anulează</button>
              <button className="btn btn-primary" onClick={salveaza} disabled={saving}><i className="ti ti-check" /> {saving ? 'Se salvează…' : 'Confirmă plata'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
