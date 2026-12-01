import { useEffect, useMemo, useState } from 'react'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { useImobile } from '../../../shared/hooks/useImobile'
import { getLocuriConsum, addLocConsum, updateLocConsum, deleteLocConsum } from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'

export const CATEGORII = [
  { k: 'energie',   et: 'Energie electrică', ic: 'ti-bolt' },
  { k: 'gaz',       et: 'Gaz',               ic: 'ti-flame' },
  { k: 'apa',       et: 'Apă',               ic: 'ti-droplet' },
  { k: 'internet',  et: 'Internet',          ic: 'ti-wifi' },
  { k: 'telefonie', et: 'Telefonie',         ic: 'ti-phone' },
]
const FURNIZORI = ['PPC', 'Engie', 'Premier Energy', 'Nova Power & Gas', 'Hidroelectrica', 'Digi', 'Vodafone']
const gol = (imobilId = '') => ({ imobilId, spatiuId: '', categorie: 'energie', furnizor: '', codLocConsum: '', pod: '', codClient: '', nrContract: '', adresa: '', observatii: '', activ: true })

export default function LocuriConsum() {
  const toast = useToast()
  const { isAdmin } = useAuth()
  const { imobile, spatii } = useImobile()
  const [locuri, setLocuri] = useState([])
  const [filtruImobil, setFiltruImobil] = useState('')
  const [form, setForm] = useState(null)
  const [editId, setEditId] = useState(null)
  const [saving, setSaving] = useState(false)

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
  const set = (c) => (e) => setForm(f => ({ ...f, [c]: e.target.value }))

  return (
    <>
      <Topbar title="Locuri de consum" subtitle="Utilitățile fiecărui imobil: energie, gaz, apă, internet, telefonie">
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
                <div className="form-group"><label>Nr. contract</label><input value={form.nrContract} onChange={set('nrContract')} /></div>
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
