import { useEffect, useRef, useState } from 'react'
import { useToast } from './Toast'
import { useAuth } from '../context/AuthContext'
import { getDocumenteDe, addDocument, updateDocument, deleteDocument, getDocumenteFurnizor, addDocumentFurnizor } from '../firebase/firestore'
import { uploadDocumentFirebase, formatBytes } from '../../modules/administrare/services/storageService'
import { mesajEroare } from '../utils/eroare'
import { confirma } from './Confirmare'

// Actele unei entități (client, imobil, furnizor), chiar în fișa ei. Sunt aceleași documente ca în Bibliotecă.
const TIPURI = {
  PF: ['Carte de identitate', 'Contract de închiriere', 'Act adițional', 'Procură', 'Dovadă venit', 'Altul'],
  PJ: ['Contract de închiriere', 'Act adițional', 'Certificat înregistrare ORC', 'CUI / CIF', 'Statut firmă', 'Hotărâre AGA', 'Împuternicire', 'Altul'],
  imobil: ['Act de proprietate', 'Contract vânzare-cumpărare', 'Extras carte funciară', 'Extras de informare', 'Autorizație construcție', 'Certificat energetic', 'Releveu / Plan cadastral', 'Asigurare imobil', 'Altul'],
  furnizor: ['Contract furnizare', 'Act adițional', 'Ofertă', 'Corespondență', 'Altul'],
}
const AN = new Date().getFullYear()
const ANI = Array.from({ length: 10 }, (_, i) => AN - i)

// entityType: 'client' | 'imobil' | 'furnizor' · tip: cheia din TIPURI · poate: are voie să adauge / redenumească / șteargă
export default function DocumenteEntitate({ entityType, entityId, entityNume, tip, poate, imobilId = null }) {
  const toast = useToast()
  const { user } = useAuth()
  const [docs, setDocs] = useState([])
  const [incarc, setIncarc] = useState(true)
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState({ nume: '', tip: '', tipCustom: '', an: AN })
  const [fisier, setFisier] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef()

  const incarca = async () => {
    setIncarc(true)
    try {
      const l = entityType === 'furnizor' ? await getDocumenteFurnizor(entityId) : await getDocumenteDe(entityType, entityId, imobilId)
      setDocs(l)
    } catch (e) { toast(mesajEroare(e, 'Încărcare documente'), 'error') }
    setIncarc(false)
  }
  useEffect(() => { incarca() }, [entityId])

  const alege = async (e) => {
    const file = e.target.files[0]; if (!file) return
    setUploading(true)
    try {
      const r = await uploadDocumentFirebase(file, `documente/biblioteca/${entityType}`)
      setFisier(r)
      setForm(f => ({ ...f, nume: f.nume || file.name.replace(/\.[^.]+$/, '') }))
    } catch (err) { toast(mesajEroare(err, 'Încărcare fișier'), 'error') }
    setUploading(false); e.target.value = ''
  }
  const deschide = () => { setForm({ nume: '', tip: '', tipCustom: '', an: AN }); setFisier(null); setModal(true) }
  const salveaza = async () => {
    if (!fisier) return toast('Încarcă un fișier mai întâi.', 'error')
    if (!form.nume.trim()) return toast('Completează numele documentului.', 'error')
    const tipDoc = form.tip === 'Altul' ? form.tipCustom : form.tip
    setSaving(true)
    try {
      const data = {
        entityType, entityId, entityNume, nume: form.nume.trim(), tip: tipDoc || form.nume.trim(), an: Number(form.an),
        url: fisier.url, path: fisier.path, format: fisier.format || 'pdf', marime: fisier.bytes || 0, uploadatDe: user?.uid,
      }
      if (entityType === 'furnizor') await addDocumentFurnizor(data); else await addDocument(imobilId ? { ...data, imobilId } : data)
      toast('Document adăugat.'); setModal(false); await incarca()
    } catch (e) { toast(mesajEroare(e, 'Salvare document'), 'error') }
    setSaving(false)
  }
  const redenumeste = async (d) => {
    const n = window.prompt('Nume nou pentru document:', d.nume)
    if (!n || !n.trim() || n.trim() === d.nume) return
    try { await updateDocument(d.id, { nume: n.trim() }); await incarca() } catch (e) { toast(mesajEroare(e, 'Redenumire'), 'error') }
  }
  const sterge = async (d) => {
    if (!(await confirma(`Ștergi „${d.nume}”?`))) return
    try { await deleteDocument(d.id); toast('Document șters.'); await incarca() } catch (e) { toast(mesajEroare(e, 'Ștergere'), 'error') }
  }

  const pe_ani = Object.entries(docs.reduce((m, d) => {
    const an = d.an || new Date((d.uploadatLa?.seconds || Date.now() / 1000) * 1000).getFullYear()
    ;(m[an] ||= []).push(d); return m
  }, {})).sort((a, b) => b[0] - a[0])

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, color: 'var(--slate)' }}>{incarc ? 'Se încarcă…' : `${docs.length} ${docs.length === 1 ? 'document' : 'documente'}`}</span>
        {poate && <button className="btn btn-primary btn-sm" onClick={deschide}><i className="ti ti-plus" /> Adaugă document</button>}
      </div>
      {!incarc && docs.length === 0 && <div style={{ color: 'var(--slate)', fontSize: 13, padding: '8px 0' }}>Niciun document încă{poate ? '. Apasă „Adaugă document”.' : '.'}</div>}
      {pe_ani.map(([an, lista]) => (
        <div key={an} style={{ marginBottom: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--slate)', textTransform: 'uppercase', letterSpacing: '.5px', padding: '4px 0' }}>{an}</div>
          {lista.map(d => {
            const pdf = d.format === 'pdf' || String(d.url || '').includes('.pdf')
            return (
              <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
                <i className={`ti ${pdf ? 'ti-file-type-pdf' : 'ti-photo'}`} style={{ fontSize: 22, color: pdf ? '#B24A4A' : 'var(--blue)' }} />
                <div style={{ flex: 1, minWidth: 140 }}>
                  <div style={{ fontWeight: 500, fontSize: 13 }}>{d.nume}</div>
                  <div style={{ fontSize: 11, color: 'var(--slate)' }}>{d.tip && d.tip !== d.nume ? `${d.tip} · ` : ''}{formatBytes(d.marime)}</div>
                </div>
                <a href={d.url} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm" title="Deschide"><i className="ti ti-eye" /></a>
                <a href={d.url} download={d.nume} className="btn btn-ghost btn-sm" title="Descarcă"><i className="ti ti-download" /></a>
                {poate && <button className="btn btn-ghost btn-sm" title="Redenumește" onClick={() => redenumeste(d)}><i className="ti ti-pencil" /></button>}
                {poate && <button className="btn btn-danger btn-sm" title="Șterge" onClick={() => sterge(d)}><i className="ti ti-trash" /></button>}
              </div>
            )
          })}
        </div>
      ))}

      {modal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(false)}>
          <div className="modal-box" style={{ width: 520, maxWidth: '96vw' }}>
            <div className="modal-head">
              <h3>Document nou — {entityNume}</h3>
              <button className="modal-close" onClick={() => setModal(false)}><i className="ti ti-x" /></button>
            </div>
            <div className="modal-body">
              <div style={{ marginBottom: 14 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => fileRef.current.click()} disabled={uploading}>
                  <i className={`ti ${uploading ? 'ti-refresh' : 'ti-upload'}`} /> {uploading ? 'Se încarcă…' : fisier ? 'Alt fișier' : 'Alege PDF / imagine'}
                </button>
                {fisier && <span style={{ marginLeft: 10, fontSize: 12 }}><i className="ti ti-check-circle" style={{ color: 'var(--green)' }} /> {fisier.fileName} ({formatBytes(fisier.bytes)})</span>}
                <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={alege} style={{ display: 'none' }} />
              </div>
              <div className="form-grid">
                <div className="form-group full"><label>Tip document</label>
                  <select value={form.tip} onChange={e => setForm(f => ({ ...f, tip: e.target.value }))}>
                    <option value="">— alege —</option>{(TIPURI[tip] || TIPURI.PJ).map(t => <option key={t} value={t}>{t}</option>)}
                  </select></div>
                {form.tip === 'Altul' && <div className="form-group full"><label>Denumire tip</label><input value={form.tipCustom} onChange={e => setForm(f => ({ ...f, tipCustom: e.target.value }))} /></div>}
                <div className="form-group full"><label>Numele documentului *</label><input value={form.nume} onChange={e => setForm(f => ({ ...f, nume: e.target.value }))} /></div>
                <div className="form-group"><label>An</label>
                  <select value={form.an} onChange={e => setForm(f => ({ ...f, an: Number(e.target.value) }))}>{ANI.map(y => <option key={y} value={y}>{y}</option>)}</select></div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setModal(false)}>Anulează</button>
              <button className="btn btn-primary" onClick={salveaza} disabled={saving || !fisier}><i className="ti ti-device-floppy" /> {saving ? 'Se salvează…' : 'Salvează'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
