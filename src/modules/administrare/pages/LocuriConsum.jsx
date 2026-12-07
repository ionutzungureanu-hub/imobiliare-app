import { useEffect, useMemo, useState } from 'react'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { useImobile } from '../../../shared/hooks/useImobile'
import { getLocuriConsum, addLocConsum, updateLocConsum, deleteLocConsum, getEntitatiEmitente, getFacturiUtilitati } from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import { LOCURI_SEED } from '../data/locuriSeed'
import { FRECVENTE, etFrecventa, facturiLoc, frecventaLoc, sugereaza, seMatchFurnizor } from '../services/frecventaFacturi'

export const CATEGORII = [
  { k: 'energie',   et: 'Energie electrică', ic: 'ti-bolt' },
  { k: 'gaz',       et: 'Gaz',               ic: 'ti-flame' },
  { k: 'apa',       et: 'Apă',               ic: 'ti-droplet' },
  { k: 'internet',  et: 'Internet',          ic: 'ti-wifi' },
  { k: 'telefonie', et: 'Telefonie',         ic: 'ti-phone' },
]
const FURNIZORI = ['PPC', 'Engie', 'Premier Energy', 'Nova Power & Gas', 'Hidroelectrica', 'Digi', 'Vodafone', 'E.ON']
const gol = (imobilId = '') => ({ imobilId, spatiuId: '', categorie: 'energie', furnizor: '', codLocConsum: '', pod: '', codClient: '', nrContract: '', titular: '', adresa: '', observatii: '', platitorId: '', platitorNume: '', card: '', frecventa: '', activ: true })

// Tabelul unic al locurilor de consum (furnizor + imobil + serviciu + cod + frecvență + plătitor).
// Folosit și în pagina Furnizori (vederea „Locuri de consum” și fila „Imobile” din fișa furnizorului): datele sunt aceleași peste tot.
export default function LocuriConsum({ incorporat = false, locuri: extLocuri, facturi: extFacturi, onSchimbat, furnizor: furnizorFix = '' } = {}) {
  const toast = useToast()
  const { isAdmin } = useAuth()
  const { imobile, spatii } = useImobile()
  const [locuriL, setLocuri] = useState([])
  const [facturiL, setFacturiL] = useState([])
  const [grupare, setGrupare] = useState('imobil') // 'imobil' | 'furnizor'
  const [filtruFurn, setFiltruFurn] = useState('')
  const locuri = extLocuri ?? locuriL
  const facturi = extFacturi ?? facturiL
  const [filtruImobil, setFiltruImobil] = useState('')
  const [form, setForm] = useState(null)
  const [editId, setEditId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [imp, setImp] = useState(null) // rânduri import rapid
  const [firme, setFirme] = useState([])
  useEffect(() => { getEntitatiEmitente().then(setFirme).catch(() => {}) }, [])

  const incarca = async () => {
    try { if (onSchimbat) await onSchimbat(); else setLocuri(await getLocuriConsum()) }
    catch (e) { toast(mesajEroare(e, 'Încărcare locuri de consum'), 'error') }
  }
  useEffect(() => { if (!extLocuri && (imobile.length || isAdmin)) incarca() }, [imobile.length])
  useEffect(() => { if (!extFacturi) getFacturiUtilitati().then(setFacturiL).catch(() => {}) }, [])

  const furnizorActiv = furnizorFix || filtruFurn
  const locuriVizibile = useMemo(() => locuri.filter(l => (!filtruImobil || l.imobilId === filtruImobil) && (!furnizorActiv || seMatchFurnizor(l.furnizor, furnizorActiv))), [locuri, filtruImobil, furnizorActiv])
  const imobileVizibile = useMemo(() => imobile.filter(i => (!filtruImobil || i.id === filtruImobil) && (!furnizorActiv || locuriVizibile.some(l => l.imobilId === i.id))), [imobile, filtruImobil, furnizorActiv, locuriVizibile])
  const dinImobil = (id) => locuriVizibile.filter(l => l.imobilId === id)
  const furnizoriL = useMemo(() => [...new Set(locuri.map(l => String(l.furnizor || '').trim()).filter(Boolean))].sort(), [locuri])
  const numeImobil = (id) => imobile.find(i => i.id === id)?.nume || '–'
  const info = (l) => { const fl = facturiLoc(l, facturi); return { frec: frecventaLoc(l, fl), sug: !l.frecventa && !!sugereaza(fl), ultima: fl[fl.length - 1] } }
  const zi = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('.')
  const celFrec = (l) => { const i = info(l); return <td>{etFrecventa(i.frec)}{i.sug && <small style={{ color: '#888' }}> · din istoric</small>}</td> }
  const celUltima = (l) => { const i = info(l); return <td style={{ fontSize: 12 }}>{i.ultima ? zi(i.ultima.dataEmitere) : '–'}</td> }
  const actiuni = (l) => (
    <td style={{ whiteSpace: 'nowrap' }}>
      <button className="btn btn-ghost btn-sm" onClick={() => deschide(l)}><i className="ti ti-pencil" /></button>
      <button className="btn btn-danger btn-sm" onClick={() => sterge(l)}><i className="ti ti-trash" /></button>
    </td>
  )
  const spatiiImobil = (id) => spatii.filter(s => s.imobilId === id)
  const nume = (id) => spatii.find(s => s.id === id)?.denumire

  const deschide = (l = null, imobilId = '') => { setEditId(l?.id || null); setForm(l ? { ...gol(), ...l } : { ...gol(imobilId || filtruImobil || imobile[0]?.id || ''), furnizor: furnizorFix || filtruFurn }) }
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

  const butoane = (<>
    <button className="btn btn-ghost btn-sm" onClick={deschideImport}><i className="ti ti-list-check" /> Import rapid</button>
    <button className="btn btn-primary btn-sm" onClick={() => deschide()}><i className="ti ti-plus" /> Loc de consum</button>
  </>)
  return (
    <>
      {!incorporat && <Topbar title="Locuri de consum" subtitle="Utilitățile fiecărui imobil: energie, gaz, apă, internet, telefonie">{butoane}</Topbar>}
      <div className={incorporat ? '' : 'content'}>
        <div style={{ marginBottom: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {!furnizorFix && (
            <div style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
              {[['imobil', 'Pe imobil'], ['furnizor', 'Pe furnizor']].map(([k, et]) => (
                <button key={k} onClick={() => setGrupare(k)} style={{ border: 'none', padding: '6px 12px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, background: grupare === k ? 'var(--blue)' : '#fff', color: grupare === k ? '#fff' : 'var(--slate)' }}>{et}</button>
              ))}
            </div>
          )}
          <select value={filtruImobil} onChange={e => setFiltruImobil(e.target.value)}>
            <option value="">Toate imobilele</option>
            {imobile.map(i => <option key={i.id} value={i.id}>{i.nume}</option>)}
          </select>
          {!furnizorFix && <select value={filtruFurn} onChange={e => setFiltruFurn(e.target.value)}>
            <option value="">Toți furnizorii</option>
            {furnizoriL.map(f => <option key={f} value={f}>{f}</option>)}
          </select>}
          {incorporat && <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>{butoane}</span>}
        </div>
        {grupare === 'furnizor' && !furnizorFix ? (
          locuriVizibile.length === 0 ? <div className="card"><div className="empty"><i className="ti ti-plug-connected" /><p>Niciun loc de consum.</p></div></div> :
          [...new Set(locuriVizibile.map(l => String(l.furnizor || 'Fără furnizor').trim()))].sort().map(fz => {
            const rows = locuriVizibile.filter(l => String(l.furnizor || 'Fără furnizor').trim() === fz)
            return (
              <div key={fz} className="card" style={{ marginBottom: 16 }}>
                <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <b>{fz}</b><span style={{ color: '#666', fontSize: 13 }}>{rows.length} {rows.length === 1 ? 'loc' : 'locuri'} · {new Set(rows.map(r => r.imobilId)).size} imobile</span>
                </div>
                <div style={{ overflowX: 'auto' }}><table>
                  <thead><tr><th>Imobil</th><th>Serviciu</th><th>Cod loc consum / POD</th><th>Cod client</th><th>Frecvență</th><th>Ultima factură</th><th>Stare</th><th /></tr></thead>
                  <tbody>{rows.sort((a, b) => numeImobil(a.imobilId).localeCompare(numeImobil(b.imobilId))).map(l => (
                    <tr key={l.id} style={{ opacity: l.activ === false ? 0.55 : 1 }}>
                      <td>{numeImobil(l.imobilId)}<div style={{ fontSize: 12, color: '#777' }}>{nume(l.spatiuId) || 'Întreg imobilul'}</div></td>
                      <td>{CATEGORII.find(c => c.k === l.categorie)?.et || '–'}</td>
                      <td style={{ fontSize: 12 }}>{l.codLocConsum || l.pod || '–'}</td><td>{l.codClient || '–'}</td>
                      {celFrec(l)}{celUltima(l)}<td>{l.activ === false ? 'Inactiv' : 'Activ'}</td>{actiuni(l)}
                    </tr>
                  ))}</tbody>
                </table></div>
              </div>
            )
          })
        ) : (<>
        {imobileVizibile.length === 0 && <div className="card"><div className="empty"><i className="ti ti-building" /><p>{furnizorFix ? 'Niciun imobil alocat acestui furnizor. Adaugă primul loc de consum.' : 'Niciun imobil disponibil.'}</p>{furnizorFix && <button className="btn btn-primary btn-sm" onClick={() => deschide()}><i className="ti ti-plus" /> Adaugă imobil</button>}</div></div>}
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
                      <thead><tr><th>Furnizor</th><th>Cod loc consum</th><th>POD</th><th>Cod client</th><th>Spațiu</th><th>Frecvență</th><th>Ultima factură</th><th>Stare</th><th /></tr></thead>
                      <tbody>
                        {rows.map(l => (
                          <tr key={l.id} style={{ opacity: l.activ === false ? 0.55 : 1 }}>
                            <td>{l.furnizor || '–'}</td><td>{l.codLocConsum || '–'}</td><td style={{ fontSize: 12 }}>{l.pod || '–'}</td><td>{l.codClient || '–'}</td>
                            <td>{nume(l.spatiuId) || 'Întreg imobilul'}</td>{celFrec(l)}{celUltima(l)}<td>{l.activ === false ? 'Inactiv' : 'Activ'}</td>
                            {actiuni(l)}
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
        </>)}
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
                <div className="form-group"><label>Frecvența facturilor</label>
                  <select value={form.frecventa || ''} onChange={set('frecventa')}>
                    <option value="">Automat (din istoric){editId && (() => { const sg = sugereaza(facturiLoc(form, facturi)); return sg ? ` · acum: ${etFrecventa(sg.frecventa)}, în jurul zilei ${sg.zi}` : ' · fără istoric: lunar' })()}</option>
                    {FRECVENTE.map(f => <option key={f.k} value={f.k}>{f.et}</option>)}</select></div>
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
