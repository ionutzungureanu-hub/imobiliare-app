import { useEffect, useMemo, useState } from 'react'
import Taburi from '../../../shared/components/Taburi'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { useImobile } from '../../../shared/hooks/useImobile'
import { getFurnizori, addFurnizor, updateFurnizor, deleteFurnizor, getLocuriConsum, getFacturiUtilitati } from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import LocuriConsum, { CATEGORII } from './LocuriConsum'
import DocumenteEntitate from '../../../shared/components/DocumenteEntitate'
import DePlatit from './DePlatit'
import DePrimit from './DePrimit'
import { facturiLoc, stareLuna, lunaCurenta } from '../services/frecventaFacturi'

const UZUALI = [
  { nume: 'PPC', categorii: ['energie', 'gaz'], domenii: ['ppcgroup.com', 'ppcenergy.ro'] },
  { nume: 'Engie', categorii: ['gaz'], domenii: ['engie.ro'] },
  { nume: 'Premier Energy', categorii: ['energie'], domenii: ['premierenergy.ro'] },
  { nume: 'Nova Power & Gas', categorii: ['energie'], domenii: ['novapg.ro'] },
  { nume: 'Hidroelectrica', categorii: ['energie'], domenii: ['hidroelectrica.ro'] },
  { nume: 'E.ON', categorii: ['energie'], domenii: ['eon-romania.ro', 'eon.ro', 'myline-eon.ro'] },
  { nume: 'Digi', categorii: ['internet'], domenii: ['digi.ro'] },
  { nume: 'Vodafone', categorii: ['telefonie'], domenii: ['vodafone.ro'] },
]
const gol = () => ({ nume: '', categorii: [], domeniiText: '', contact: '', contPlata: '', observatii: '', activ: true })
const listaDin = (t) => String(t || '').split(/[\n,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean)
const lei = (v) => (Number(v) || 0).toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const zi = (iso) => (iso ? String(iso).split('T')[0].split('-').reverse().join('.') : '')
// Legătura cu facturile și locurile de consum se face după primul cuvânt din nume (ca la importul din e-mail)
const cheie = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9. ]/g, '').trim().split(/\s+/)[0] || ''
const seMatch = (a, b) => { const x = cheie(a), y = cheie(b); return !!x && x === y }

export default function Furnizori() {
  const toast = useToast()
  const { isAdmin } = useAuth()
  const { imobile } = useImobile()
  const [lista, setLista] = useState([])
  const [locuri, setLocuri] = useState([])
  const [facturi, setFacturi] = useState([])
  const [incarc, setIncarc] = useState(true)
  const [deschis, setDeschis] = useState(null)
  const [tab, setTab] = useState('Date')
  const [vedere, setVedere] = useState('furnizori') // 'furnizori' | 'deplatit'
  const [form, setForm] = useState(null)
  const [editId, setEditId] = useState(null)
  const [saving, setSaving] = useState(false)

  const incarca = async () => {
    setIncarc(true)
    try {
      const [f, l, fa] = await Promise.all([getFurnizori(), getLocuriConsum().catch(() => []), getFacturiUtilitati().catch(() => [])])
      setLista(f.sort((a, b) => String(a.nume).localeCompare(String(b.nume))))
      setLocuri(l); setFacturi(fa)
    } catch (e) { toast(mesajEroare(e, 'Încărcare furnizori'), 'error') }
    setIncarc(false)
  }
  useEffect(() => { incarca() }, [])
  const furn = deschis ? lista.find(f => f.id === deschis) : null
  const numeImobil = (id) => imobile.find(i => i.id === id)?.nume || '–'
  const locuriF = useMemo(() => furn ? locuri.filter(l => seMatch(l.furnizor, furn.nume)) : [], [furn, locuri])
  const facturiF = useMemo(() => furn ? facturi.filter(f => seMatch(f.furnizor, furn.nume)).sort((a, b) => String(b.dataEmitere || '').localeCompare(String(a.dataEmitere || ''))) : [], [furn, facturi])

  // Pe furnizor: câte imobile / locuri are, câte facturi se așteaptă luna aceasta și câte au venit
  const rezumat = (f) => {
    const l = locuri.filter(x => seMatch(x.furnizor, f.nume))
    const luna = lunaCurenta()
    const st = l.map(x => stareLuna(x, facturiLoc(x, facturi), luna)).filter(r => r.asteptata)
    const ultima = facturi.filter(x => seMatch(x.furnizor, f.nume)).map(x => String(x.dataEmitere || '').slice(0, 10)).sort().pop()
    return { imobile: [...new Set(l.map(x => numeImobil(x.imobilId)))], locuri: l.length, asteptate: st.length, primite: st.filter(r => r.stare === 'primita').length, ultima }
  }
  const deschide = (f = null) => {
    setEditId(f?.id || null)
    setForm(f ? { ...gol(), ...f, domeniiText: (f.domenii || []).join('\n') } : gol())
  }
  const salveaza = async () => {
    if (!form.nume.trim()) return toast('Scrie numele furnizorului.', 'error')
    setSaving(true)
    try {
      const { domeniiText, id, ...rest } = form
      const data = { ...rest, nume: form.nume.trim(), domenii: listaDin(domeniiText) }
      if (editId) await updateFurnizor(editId, data); else await addFurnizor(data)
      toast('Furnizor salvat.'); setForm(null); await incarca()
    } catch (e) { toast(mesajEroare(e, 'Salvare furnizor'), 'error') }
    setSaving(false)
  }
  const sterge = async (f) => {
    if (!window.confirm(`Ștergi furnizorul „${f.nume}”? Facturile și locurile de consum rămân neschimbate.`)) return
    try { await deleteFurnizor(f.id); setDeschis(null); toast('Furnizor șters.'); await incarca() } catch (e) { toast(mesajEroare(e, 'Ștergere'), 'error') }
  }
  const adaugaUzuali = async () => {
    setSaving(true)
    try {
      const existente = lista.map(f => cheie(f.nume))
      for (const u of UZUALI.filter(u => !existente.includes(cheie(u.nume)))) await addFurnizor({ ...u, activ: true })
      toast('Furnizorii uzuali au fost adăugați.'); await incarca()
    } catch (e) { toast(mesajEroare(e, 'Adăugare furnizori'), 'error') }
    setSaving(false)
  }
  const bifeaza = (k) => setForm(f => ({ ...f, categorii: f.categorii?.includes(k) ? f.categorii.filter(x => x !== k) : [...(f.categorii || []), k] }))
  const set = (c) => (e) => setForm(f => ({ ...f, [c]: e.target.value }))
  const et = (k) => CATEGORII.find(c => c.k === k)?.et || k

  const tabStil = (on) => ({ padding: '10px 16px', border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, borderBottom: `3px solid ${on ? 'var(--blue)' : 'transparent'}`, color: on ? 'var(--blue)' : 'var(--slate)' })

  return (
    <>
      <Topbar title="Furnizori" subtitle="Cei care ne trimit facturi: locurile de consum și facturile lor">
        {isAdmin && !furn && <button className="btn btn-primary btn-sm" onClick={() => deschide()}><i className="ti ti-plus" /> Furnizor</button>}
      </Topbar>
      <div className="content">
        {!furn && <Taburi activ={vedere} onSchimba={setVedere} taburi={[{ key: 'furnizori', label: 'Furnizori' }, { key: 'locuri', label: 'Locuri de consum' }, { key: 'deprimit', label: 'De primit' }, { key: 'deplatit', label: 'De plătit' }]} />}
        {!furn && vedere === 'deplatit' && !incarc && (
          <DePlatit facturi={facturi} locuri={locuri} imobile={imobile} onSchimbat={incarca}
            contPlata={(f) => lista.find(x => seMatch(x.nume, f.furnizor))?.contPlata || ''} />
        )}
        {!furn && vedere === 'locuri' && !incarc && <LocuriConsum incorporat locuri={locuri} facturi={facturi} onSchimbat={incarca} />}
        {!furn && vedere === 'deprimit' && !incarc && <DePrimit locuri={locuri} facturi={facturi} imobile={imobile} />}
        {!furn && vedere === 'furnizori' && (
          <div className="card">
            {incarc ? <div className="empty"><p>Se încarcă…</p></div> : lista.length === 0 ? (
              <div className="empty">
                <i className="ti ti-plug-connected" />
                <p>Nu ai adăugat încă niciun furnizor.</p>
                {isAdmin && <button className="btn btn-primary" onClick={adaugaUzuali} disabled={saving}><i className="ti ti-list-check" /> Adaugă furnizorii uzuali (PPC, Engie, Nova, Hidroelectrica, E.ON, Digi, Vodafone…)</button>}
              </div>
            ) : (
              <table>
                <thead><tr><th>Furnizor</th><th>Servicii</th><th>Imobile</th><th>Locuri</th><th>Luna aceasta</th><th>Ultima factură</th><th>Stare</th></tr></thead>
                <tbody>
                  {lista.map(f => (
                    <tr key={f.id} style={{ cursor: 'pointer', opacity: f.activ === false ? .55 : 1 }} onClick={() => { setDeschis(f.id); setTab('Date') }}>
                      <td><b>{f.nume}</b></td>
                      <td>{(f.categorii || []).map(et).join(', ') || '–'}</td>
                      <td title={rezumat(f).imobile.join(', ')}>{rezumat(f).imobile.length || '–'}</td>
                      <td>{rezumat(f).locuri || '–'}</td>
                      <td>{rezumat(f).asteptate ? `${rezumat(f).primite} din ${rezumat(f).asteptate} primite` : '–'}</td>
                      <td style={{ fontSize: 12 }}>{rezumat(f).ultima ? zi(rezumat(f).ultima) : '–'}</td>
                      <td>{f.activ === false ? 'Inactiv' : 'Activ'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {isAdmin && lista.length > 0 && <div style={{ padding: '10px 16px', fontSize: 12, color: '#666', borderTop: '1px solid var(--border)' }}>Domeniile de aici se adaugă automat la lista de expeditori de la care se citesc facturile din e-mail.</div>}
          </div>
        )}

        {furn && (
          <>
            <div style={{ marginBottom: 12 }}><button className="btn btn-ghost btn-sm" onClick={() => setDeschis(null)}><i className="ti ti-chevron-left" /> Toți furnizorii</button></div>
            <div className="card">
              <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <b style={{ fontSize: 18 }}>{furn.nume}</b>
                {isAdmin && <span>
                  <button className="btn btn-ghost btn-sm" onClick={() => deschide(furn)}><i className="ti ti-pencil" /> Editează</button>{' '}
                  <button className="btn btn-danger btn-sm" onClick={() => sterge(furn)}><i className="ti ti-trash" /></button>
                </span>}
              </div>
              <div style={{ padding: '10px 12px 0' }}><Taburi activ={tab} onSchimba={setTab} style={{ marginBottom: 0 }} taburi={['Date', 'Imobile', 'Facturi primite', 'Acte'].map(t => ({ key: t, label: t }))} /></div>
              <div style={{ padding: 16, fontSize: 14, lineHeight: 1.9 }}>
                {tab === 'Date' && (
                  <>
                    <div><b>Servicii:</b> {(furn.categorii || []).map(et).join(', ') || '–'}</div>
                    <div><b>Domenii e-mail:</b> {(furn.domenii || []).join(', ') || '–'}</div>
                    <div><b>Contact:</b> {furn.contact || '–'}</div>
                    <div><b>Cont pentru plată:</b> {furn.contPlata || '–'}</div>
                    {furn.observatii && <div><b>Observații:</b> {furn.observatii}</div>}
                  </>
                )}
                {tab === 'Imobile' && <LocuriConsum incorporat furnizor={furn.nume} locuri={locuri} facturi={facturi} onSchimbat={incarca} />}
                {tab === 'Acte' && <DocumenteEntitate entityType="furnizor" entityId={furn.id} entityNume={furn.nume} tip="furnizor" poate={isAdmin} />}
                {tab === 'Facturi primite' && (facturiF.length === 0 ? <span style={{ color: '#666' }}>Nicio factură primită de la acest furnizor.</span> : (
                  <table>
                    <thead><tr><th>Emisă</th><th>Nr. factură</th><th>Imobil</th><th style={{ textAlign: 'right' }}>Total (lei)</th><th>Stare</th><th>Plată</th></tr></thead>
                    <tbody>{facturiF.map(f => (
                      <tr key={f.id}><td>{zi(f.dataEmitere)}</td><td>{`${f.serie || ''} ${f.nrFactura || ''}`.trim() || '–'}</td><td>{f.imobilId ? numeImobil(f.imobilId) : 'Neatribuită'}</td>
                        <td style={{ textAlign: 'right' }}>{lei(f.totalCuTva)}</td><td>{f.validare?.stare === 'OK' ? 'OK' : 'de verificat'}</td>
                        <td>{f.plata ? <span className="badge badge-green">Plătită {zi(f.plata.data)}</span> : Number(f.totalCuTva) > 0 ? <span className="badge badge-amber">De plătit</span> : '–'}</td></tr>
                    ))}</tbody>
                  </table>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {form && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setForm(null)}>
          <div className="modal-box" style={{ width: 560 }}>
            <div className="modal-head">
              <h3>{editId ? 'Editează furnizor' : 'Furnizor nou'}</h3>
              <button className="modal-close" onClick={() => setForm(null)}><i className="ti ti-x" /></button>
            </div>
            <div className="modal-body" style={{ maxHeight: '75vh', overflowY: 'auto' }}>
              <div className="form-grid">
                <div className="form-group full"><label>Nume *</label><input value={form.nume} onChange={set('nume')} placeholder="ex. Digi" /></div>
                <div className="form-group full"><label>Servicii</label>
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                    {CATEGORII.map(c => <label key={c.k} style={{ fontWeight: 400 }}><input type="checkbox" checked={(form.categorii || []).includes(c.k)} onChange={() => bifeaza(c.k)} /> {c.et}</label>)}
                  </div></div>
                <div className="form-group full"><label>Domenii e-mail de pe care vin facturile (câte unul pe rând)</label>
                  <textarea rows={3} value={form.domeniiText} onChange={set('domeniiText')} placeholder={'ex.\ndigi.ro'} /></div>
                <div className="form-group"><label>Contact</label><input value={form.contact} onChange={set('contact')} /></div>
                <div className="form-group"><label>Cont pentru plată</label><input value={form.contPlata} onChange={set('contPlata')} /></div>
                <div className="form-group full"><label>Observații</label><input value={form.observatii} onChange={set('observatii')} /></div>
                <div className="form-group"><label><input type="checkbox" checked={form.activ !== false} onChange={e => setForm(f => ({ ...f, activ: e.target.checked }))} /> Activ</label></div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>Anulează</button>
              <button className="btn btn-primary" onClick={salveaza} disabled={saving}><i className="ti ti-device-floppy" /> {saving ? 'Se salvează…' : 'Salvează'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
