import { useEffect, useMemo, useState } from 'react'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { useImobile } from '../../../shared/hooks/useImobile'
import { getLocuriConsum, addLocConsum, updateLocConsum, deleteLocConsum, getEntitatiEmitente } from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import { LOCURI_SEED } from '../data/locuriSeed'

export const CATEGORII = [
  { k: 'energie',   et: 'Energie electrică', ic: 'ti-bolt' },
  { k: 'gaz',       et: 'Gaz',               ic: 'ti-flame' },
  { k: 'apa',       et: 'Apă',               ic: 'ti-droplet' },
  { k: 'internet',  et: 'Internet',          ic: 'ti-wifi' },
  { k: 'telefonie', et: 'Telefonie',         ic: 'ti-phone' },
]
const FURNIZORI = ['PPC', 'Engie', 'Premier Energy', 'Nova Power & Gas', 'Hidroelectrica', 'Digi', 'Vodafone', 'E.ON']
const gol = (imobilId = '') => ({ imobilId, spatiuId: '', categorie: 'energie', furnizor: '', codLocConsum: '', pod: '', codClient: '', nrContract: '', titular: '', adresa: '', observatii: '', platitorId: '', platitorNume: '', card: '', activ: true })

export default function LocuriConsum() {
  const toast = useToast()
  const { isAdmin } = useAuth()
  const { imobile, spatii } = useImobile()
  const [locuri, setLocuri] = useState([])
  const [filtruImobil, setFiltruImobil] = useState('')
  const [form, setForm] = useState(null)
  const [editId, setEditId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [imp, setImp] = useState(null) // rânduri import rapid
  const [firme, setFirme] = useState([])
  useEffect(() => { getEntitatiEmitente().then(setFirme).catch(() => {}) }, [])

  const incarca = async () => { try { setLocuri(await getLocuriConsum()) } catch (e) { toast(mesajEroare(e, 'Încărcare locuri de consum'), 'error') } }
  useEffect(() => { if (imobile.length || isAdmin) incarca() }, [imobile.length])

  const imobileVizibile = useMemo(() => imobile.filter(i => !filtruImobil || i.id === filtruImobil), [imobile, filtruImobil])
  const dinImobil = (id) => locuri.filter(l => l.imobilId === id)
  const spatiiImobil = (id) => spatii.filter(s => s.imobilId === id)
  const nume = (id) => spatii.find(s => s.id === id)?.denumire

  const deschide = (l = null, imobilId = '') => { setEditId(l?.id || null); setForm(l ? { ...gol(), ...l } : gol(imobilId || filtruImobil || imobile[0]?.id || '')) }
  const salveaza = async () => {
    if (!form.imobilId) return toast('Alege imobilul.', 'error')
    if (!form.codLocConsum.trim() && !form.pod.trim() && !form.codClient.trim()) return toast('Completează cel puțin codul locului de consum, POD sau codul de client.', 'error')
    setSaving(true)
    try {
      const { id, creatLa, modificatLa, ...data } = form
      const curat = { ...data, codLocConsum: data.codLocConsum.trim(), pod: data.pod.trim(), codClient: data.codClient.trim() }
      if (editId) await updateLocConsum(editId, curat); else await addLocConsum(curat)
      toast('Salvat.'); setForm(null); await incarca()
    } catch (e) { toast(mesajEroare(e, 'Salvare'), 'error') }
    setSaving(false)
  }
  const sterge = async (l) => {
    if (!window.confirm(`Ștergi locul de consum ${l.codLocConsum || l.pod || l.codClient}?`)) return
    try { await deleteLocConsum(l.id); await incarca() } catch (e) { toast(mesajEroare(e, 'Ștergere'), 'error') }
  }
  const cheie = (l) => `${l.furnizor}|${l.codLocConsum || l.pod || l.codClient}`.toLowerCase()
  const deschideImport = () => {
    const existente = new Set(locuri.map(cheie))
    setImp(LOCURI_SEED.map((r, i) => ({ ...gol(), ...r, _i: i, imobilId: '', spatiuId: '', _inc: !existente.has(cheie({ ...gol(), ...r })), _exista: existente.has(cheie({ ...gol(), ...r })) })))
  }
  const setR = (i, patch) => setImp(rs => rs.map(r => (r._i === i ? { ...r, ...patch } : r)))
  const imobilPeTot = (id) => setImp(rs => rs.map(r => (r._exista ? r : { ...r, imobilId: id, spatiuId: '' })))
  const importa = async () => {
    const de = imp.filter(r => r._inc && !r._exista)
    if (!de.length) return toast('Nu e nimic bifat de încărcat.', 'error')
    if (de.some(r => !r.imobilId)) return toast('Alege imobilul pentru toate rândurile bifate.', 'error')
    setSaving(true)
    try {
      for (const r of de) { const { _i, _inc, _exista, ...data } = r; await addLocConsum(data) }
      toast(`${de.length} locuri de consum încărcate.`); setImp(null); await incarca()
    } catch (e) { toast(mesajEroare(e, 'Import'), 'error') }
    setSaving(false)
  }
  const set = (c) => (e) => setForm(f => ({ ...f, [c]: e.target.value }))

  return (
    <>
      <Topbar title="Locuri de consum" subtitle="Utilitățile fiecărui imobil: energie, gaz, apă, internet, telefonie">
        <button className="btn btn-ghost btn-sm" onClick={deschideImport}><i className="ti ti-list-check" /> Import rapid</button>
        <button className="btn btn-primary btn-sm" onClick={() => deschide()}><i className="ti ti-plus" /> Loc de consum</button>
      </Topbar>
      <div className="content">
        <div style={{ marginBottom: 12 }}>
          <select value={filtruImobil} onChange={e => setFiltruImobil(e.target.value)}>
            <option value="">Toate imobilele</option>
            {imobile.map(i => <option key={i.id} value={i.id}>{i.nume}</option>)}
          </select>
        </div>
        {imobileVizibile.length === 0 && <div className="card"><div className="empty"><i className="ti ti-building" /><p>Niciun imobil disponibil.</p></div></div>}
        {imobileVizibile.map(im => (
          <div key={im.id} className="card" style={{ marginBottom: 16 }}>
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b>{im.nume}</b>
              <button className="btn btn-ghost btn-sm" onClick={() => deschide(null, im.id)}><i className="ti ti-plus" /> Adaugă</button>
            </div>
            {CATEGORII.map(cat => {
              const rows = dinImobil(im.id).filter(l => l.categorie === cat.k)
              return (
                <div key={cat.k} style={{ padding: '8px 16px' }}>
                  <div style={{ fontWeight: 600, margin: '6px 0' }}><i className={`ti ${cat.ic}`} /> {cat.et}</div>
                  {rows.length === 0 ? <div style={{ color: '#888', fontSize: 13, marginBottom: 6 }}>Nimic înregistrat.</div> : (
                    <table>
                      <thead><tr><th>Furnizor</th><th>Cod loc consum</th><th>POD</th><th>Cod client</th><th>Spațiu</th><th>Stare</th><th /></tr></thead>
                      <tbody>
                        {rows.map(l => (
                          <tr key={l.id} style={{ opacity: l.activ === false ? 0.55 : 1 }}>
                            <td>{l.furnizor || '–'}</td><td>{l.codLocConsum || '–'}</td><td style={{ fontSize: 12 }}>{l.pod || '–'}</td><td>{l.codClient || '–'}</td>
                            <td>{nume(l.spatiuId) || 'Întreg imobilul'}</td><td>{l.activ === false ? 'Inactiv' : 'Activ'}</td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              <button className="btn btn-ghost btn-sm" onClick={() => deschide(l)}><i className="ti ti-pencil" /></button>
                              <button className="btn btn-danger btn-sm" onClick={() => sterge(l)}><i className="ti ti-trash" /></button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>

      {imp && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setImp(null)}>
          <div className="modal-box" style={{ width: 1100, maxWidth: '96vw' }}>
            <div className="modal-head">
              <h3>Import rapid: alege imobilul și spațiul pentru fiecare loc de consum</h3>
              <button className="modal-close" onClick={() => setImp(null)}><i className="ti ti-x" /></button>
            </div>
            <div className="modal-body" style={{ maxHeight: '75vh', overflow: 'auto' }}>
              <div style={{ marginBottom: 10 }}>
                Același imobil pentru toate:{' '}
                <select defaultValue="" onChange={e => e.target.value && imobilPeTot(e.target.value)}>
                  <option value="">— alege —</option>{imobile.map(i => <option key={i.id} value={i.id}>{i.nume}</option>)}
                </select>
              </div>
              <table>
                <thead><tr><th /><th>Categorie</th><th>Furnizor</th><th>Cod / POD</th><th>Adresă loc de consum</th><th>Imobil</th><th>Spațiu</th></tr></thead>
                <tbody>
                  {imp.map(r => (
                    <tr key={r._i} style={{ opacity: r._exista ? 0.5 : 1 }}>
                      <td><input type="checkbox" checked={r._inc && !r._exista} disabled={r._exista} onChange={e => setR(r._i, { _inc: e.target.checked })} /></td>
                      <td>{CATEGORII.find(c => c.k === r.categorie)?.et}</td>
                      <td>{r.furnizor}</td>
                      <td style={{ fontSize: 12 }}>{r.codLocConsum || r.pod || r.codClient}{r._exista ? ' (există deja)' : ''}</td>
                      <td style={{ fontSize: 12 }}>{r.adresa || '–'}</td>
                      <td><select value={r.imobilId} disabled={r._exista} onChange={e => setR(r._i, { imobilId: e.target.value, spatiuId: '' })}>
                        <option value="">— imobil —</option>{imobile.map(i => <option key={i.id} value={i.id}>{i.nume}</option>)}</select></td>
                      <td><select value={r.spatiuId} disabled={r._exista || !r.imobilId} onChange={e => setR(r._i, { spatiuId: e.target.value })}>
                        <option value="">Întreg imobilul</option>{spatiiImobil(r.imobilId).map(s => <option key={s.id} value={s.id}>{s.denumire}</option>)}</select></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setImp(null)}>Anulează</button>
              <button className="btn btn-primary" onClick={importa} disabled={saving}><i className="ti ti-upload" /> {saving ? 'Se încarcă…' : 'Încarcă cele bifate'}</button>
            </div>
          </div>
        </div>
      )}

      {form && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setForm(null)}>
          <div className="modal-box" style={{ width: 600 }}>
            <div className="modal-head">
              <h3>{editId ? 'Editează loc de consum' : 'Loc de consum nou'}</h3>
              <button className="modal-close" onClick={() => setForm(null)}><i className="ti ti-x" /></button>
            </div>
            <div className="modal-body" style={{ maxHeight: '75vh', overflowY: 'auto' }}>
              <div className="form-grid">
                <div className="form-group"><label>Imobil *</label>
                  <select value={form.imobilId} onChange={e => setForm(f => ({ ...f, imobilId: e.target.value, spatiuId: '' }))}>
                    <option value="">— alege —</option>{imobile.map(i => <option key={i.id} value={i.id}>{i.nume}</option>)}
                  </select></div>
                <div className="form-group"><label>Spațiu (opțional)</label>
                  <select value={form.spatiuId} onChange={set('spatiuId')}>
                    <option value="">Întreg imobilul</option>{spatiiImobil(form.imobilId).map(s => <option key={s.id} value={s.id}>{s.denumire}</option>)}
                  </select></div>
                <div className="form-group"><label>Categorie *</label>
                  <select value={form.categorie} onChange={set('categorie')}>{CATEGORII.map(c => <option key={c.k} value={c.k}>{c.et}</option>)}</select></div>
                <div className="form-group"><label>Furnizor</label>
                  <input list="furnizori-lc" value={form.furnizor} onChange={set('furnizor')} placeholder="ex. PPC" />
                  <datalist id="furnizori-lc">{FURNIZORI.map(f => <option key={f} value={f} />)}</datalist></div>
                <div className="form-group"><label>Cod loc de consum</label><input value={form.codLocConsum} onChange={set('codLocConsum')} placeholder="ex. DGSVLRVL45531001" /></div>
                <div className="form-group"><label>POD (energie)</label><input value={form.pod} onChange={set('pod')} placeholder="ex. 5940107000…" /></div>
                <div className="form-group"><label>Cod client</label><input value={form.codClient} onChange={set('codClient')} /></div>
                <div className="form-group"><label>Titular</label><input value={form.titular} onChange={set('titular')} placeholder="persoană sau firmă" /></div>
                <div className="form-group"><label>Nr. contract</label><input value={form.nrContract} onChange={set('nrContract')} /></div>
                <div className="form-group"><label>Plătește cu (firmă / PJ)</label>
                  <select value={form.platitorId || ''} onChange={e => setForm(f => ({ ...f, platitorId: e.target.value, platitorNume: firme.find(x => x.id === e.target.value)?.nume || '' }))}>
                    <option value="">— nespecificat —</option>{firme.map(x => <option key={x.id} value={x.id}>{x.nume}</option>)}</select></div>
                <div className="form-group"><label>Card (etichetă)</label><input value={form.card || ''} onChange={set('card')} placeholder="ex. Revolut …1234" /></div>
                <div className="form-group full"><label>Adresă loc de consum</label><input value={form.adresa} onChange={set('adresa')} /></div>
                <div className="form-group full"><label>Observații</label><input value={form.observatii} onChange={set('observatii')} /></div>
                <div className="form-group"><label><input type="checkbox" checked={form.activ !== false} onChange={e => setForm(f => ({ ...f, activ: e.target.checked }))} /> Activ</label></div>
              </div>
              <p style={{ color: '#666', fontSize: 12 }}>Facturile primite pe email se leagă automat de imobil după codul locului de consum sau POD.</p>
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
