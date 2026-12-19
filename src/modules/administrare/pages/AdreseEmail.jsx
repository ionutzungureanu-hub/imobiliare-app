import { useEffect, useState } from 'react'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { getCasute, getUsers, saveCasuta, deleteCasuta, setAccesCasuta, updateUserProfile } from '../../../shared/firebase/firestore'
import { semnaturaHtml } from '../../../../netlify/functions/lib/semnatura.mjs'
import { mesajEroare } from '../../../shared/utils/eroare'
import { confirma } from '../../../shared/components/Confirmare'
import { SceletLista } from '../../../shared/components/Schelet'

const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/
const gol = () => ({ adresa: '', nume: '' })

// Logo: redimensionat în browser (maximum 300×120 px) și păstrat ca imagine mică direct în adresă
const pregatesteLogo = (file) => new Promise((resolve, reject) => {
  if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) return reject(new Error('Alege o imagine PNG sau JPG.'))
  const url = URL.createObjectURL(file), img = new Image()
  img.onload = () => {
    const k = Math.min(1, 300 / img.width, 120 / img.height)
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k))
    const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url)
    let d = c.toDataURL('image/png')
    if (d.length > 300000) { // fotografie / imagine grea: JPEG pe fundal alb
      const c2 = document.createElement('canvas'); c2.width = c.width; c2.height = c.height
      const x2 = c2.getContext('2d'); x2.fillStyle = '#fff'; x2.fillRect(0, 0, c.width, c.height); x2.drawImage(c, 0, 0)
      d = c2.toDataURL('image/jpeg', 0.85)
    }
    d.length > 380000 ? reject(new Error('Imaginea este prea complexă. Folosește un logo simplu.')) : resolve(d)
  }
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Nu am putut citi imaginea.')) }
  img.src = url
})

// Administrare → Adrese e-mail: adresele din Comunicare și cine le poate vedea (stabilit doar de administrator)
export default function AdreseEmail() {
  const toast = useToast()
  const [casute, setCasute] = useState([])
  const [useri, setUseri] = useState([])
  const [incarc, setIncarc] = useState(true)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [semnForm, setSemnForm] = useState(null)

  const incarca = async () => {
    setIncarc(true)
    try {
      const [c, u] = await Promise.all([getCasute(), getUsers()])
      setCasute(c); setUseri(u.filter(x => x.activ !== false).sort((a, b) => String(a.nume || a.username || a.email).localeCompare(String(b.nume || b.username || b.email))))
    } catch (e) { toast(mesajEroare(e, 'Încărcare adrese'), 'error') }
    setIncarc(false)
  }
  useEffect(() => { incarca() }, [])

  const salveaza = async () => {
    const adresa = form.adresa.trim().toLowerCase()
    if (!EMAIL_RE.test(adresa)) return toast('Adresa de e-mail nu este validă.', 'error')
    if (!form.id && casute.some(c => c.adresa === adresa)) return toast('Adresa există deja.', 'error')
    setSaving(true)
    try {
      await saveCasuta({ id: form.id, adresa, nume: form.nume.trim() || adresa.split('@')[0] })
      toast('Adresa a fost salvată'); setForm(null); await incarca()
    } catch (e) { toast(mesajEroare(e, 'Salvare adresă'), 'error') }
    setSaving(false)
  }
  const comutaActiv = async (c) => {
    try { await saveCasuta({ id: c.id, adresa: c.adresa, nume: c.nume, activ: c.activ === false }); await incarca() }
    catch (e) { toast(mesajEroare(e, 'Modificare adresă'), 'error') }
  }
  const sterge = async (c) => {
    if (!(await confirma(`Ștergi adresa ${c.adresa} din aplicație? Mesajele salvate rămân în baza de date, dar nu vor mai fi vizibile.`))) return
    try { await deleteCasuta(c.id); toast('Adresa a fost ștearsă'); await incarca() }
    catch (e) { toast(mesajEroare(e, 'Ștergere adresă'), 'error') }
  }
  const schimbaLogo = async (c, file) => {
    if (!file) return
    try { const logo = await pregatesteLogo(file); await saveCasuta({ id: c.id, adresa: c.adresa, nume: c.nume, logo }); toast('Logo salvat'); await incarca() }
    catch (e) { toast(e.message || mesajEroare(e, 'Salvare logo'), 'error') }
  }
  const stergeLogo = async (c) => {
    try { await saveCasuta({ id: c.id, adresa: c.adresa, nume: c.nume, logo: '' }); await incarca() }
    catch (e) { toast(mesajEroare(e, 'Ștergere logo'), 'error') }
  }
  const salveazaSemn = async () => {
    setSaving(true)
    try {
      const { uid, nume, functie, telefon, site } = semnForm
      await updateUserProfile(uid, { semnatura: { nume: nume.trim(), functie: functie.trim(), telefon: telefon.trim(), site: site.trim() } })
      toast('Semnătura a fost salvată'); setSemnForm(null); await incarca()
    } catch (e) { toast(mesajEroare(e, 'Salvare semnătură'), 'error') }
    setSaving(false)
  }
  const deschideSemn = (u) => setSemnForm({ uid: u.id, nume: u.semnatura?.nume ?? (u.nume || ''), functie: u.semnatura?.functie || '', telefon: u.semnatura?.telefon || '', site: u.semnatura?.site || '', previzCasuta: casute.find(c => c.activ !== false)?.id || '' })
  const comutaAcces = async (c, uid, on) => {
    setCasute(l => l.map(x => x.id === c.id ? { ...x, acces: on ? [...(x.acces || []), uid] : (x.acces || []).filter(i => i !== uid) } : x))
    try { await setAccesCasuta(c.id, uid, on) }
    catch (e) { toast(mesajEroare(e, 'Modificare drept'), 'error'); incarca() }
  }

  return (
    <>
      <Topbar title="Adrese e-mail" subtitle="Adresele din Comunicare și cine le poate vedea">
        <button className="btn btn-primary" onClick={() => setForm(gol())}><i className="ti ti-plus" /> Adresă nouă</button>
      </Topbar>
      <div className="content">
        <div className="alert alert-info">
          <i className="ti ti-info-circle" />
          <span>După ce adaugi o adresă aici, în <strong>Cloudflare → Email Routing → Routing rules</strong> creează aceeași adresă cu acțiunea <strong>Send to a Worker → rentis-email</strong>.
            Persoanele bifate pot citi mesajele adresei și pot răspunde de pe ea; cele nebifate nu o văd deloc.</span>
        </div>
        {incarc ? <SceletLista randuri={3} /> : casute.length === 0 ? (
          <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--slate)' }}>
            <i className="ti ti-mail-cog" style={{ fontSize: 34, color: 'var(--gold)' }} />
            <p style={{ margin: '8px 0 14px' }}>Nicio adresă configurată. Începe cu <strong>office@rentis.ro</strong>.</p>
            <button className="btn btn-primary" onClick={() => setForm({ adresa: 'office@rentis.ro', nume: 'Office' })}><i className="ti ti-plus" /> Adaugă office@rentis.ro</button>
          </div>
        ) : casute.map(c => (
          <div key={c.id} className="card" style={{ marginBottom: 14, padding: 16, opacity: c.activ === false ? .6 : 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
              <i className="ti ti-mail" style={{ fontSize: 20, color: 'var(--gold)' }} />
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontWeight: 700, color: 'var(--blue)' }}>{c.nume || c.adresa}</div>
                <div style={{ fontSize: 13, color: 'var(--slate)' }}>{c.adresa}</div>
              </div>
              <span className={`badge ${c.activ !== false ? 'badge-green' : 'badge-gray'}`}>{c.activ !== false ? 'Activă' : 'Dezactivată'}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setForm({ id: c.id, adresa: c.adresa, nume: c.nume || '' })}><i className="ti ti-pencil" /></button>
              <button className="btn btn-ghost btn-sm" onClick={() => comutaActiv(c)}>{c.activ !== false ? 'Dezactivează' : 'Activează'}</button>
              <button className="btn btn-danger btn-sm" onClick={() => sterge(c)}><i className="ti ti-trash" /></button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '10px 0', marginBottom: 10, borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--slate)', textTransform: 'uppercase', letterSpacing: .4 }}>Logo în semnătură</div>
              {c.logo ? <img src={c.logo} alt="logo" style={{ maxHeight: 48, maxWidth: 150, border: '1px solid var(--border)', borderRadius: 6, padding: 4, background: '#fff' }} /> : <span style={{ fontSize: 13, color: 'var(--slate)' }}>fără logo</span>}
              <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}><i className="ti ti-upload" /> {c.logo ? 'Schimbă' : 'Încarcă'}
                <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" style={{ display: 'none' }} onChange={e => { const f = e.target.files[0]; e.target.value = ''; schimbaLogo(c, f) }} /></label>
              {c.logo && <button className="btn btn-ghost btn-sm" onClick={() => stergeLogo(c)}>Elimină</button>}
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--slate)', textTransform: 'uppercase', letterSpacing: .4, marginBottom: 6 }}>
              Cine poate vedea și răspunde ({(c.acces || []).length})
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 6 }}>
              {useri.map(u => {
                const on = (c.acces || []).includes(u.id)
                return (
                  <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', border: '1px solid var(--border)', borderRadius: 8, cursor: 'pointer', background: on ? 'var(--blue-light, #E4E8F2)' : '#fff', fontSize: 13 }}>
                    <input type="checkbox" checked={on} onChange={e => comutaAcces(c, u.id, e.target.checked)} style={{ width: 17, height: 17 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.nume || u.username || u.email}{u.rol === 'admin' && <small style={{ color: 'var(--slate)' }}> · admin</small>}</span>
                  </label>
                )
              })}
            </div>
            <div style={{ fontSize: 12, color: 'var(--slate)', marginTop: 8 }}>Administratorul general vede toate adresele, indiferent de bife.</div>
          </div>
        ))}
        {!incarc && casute.length > 0 && (
          <div className="card" style={{ padding: 16 }}>
            <div style={{ fontWeight: 700, color: 'var(--blue)', marginBottom: 4 }}>Semnături (cartonașul de la finalul mesajelor)</div>
            <div style={{ fontSize: 13, color: 'var(--slate)', marginBottom: 10 }}>Se adaugă automat la fiecare mesaj trimis din Comunicare: logo-ul adresei de pe care se trimite + datele persoanei care scrie.</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
              {useri.map(u => (
                <button key={u.id} className="btn btn-ghost" onClick={() => deschideSemn(u)} style={{ justifyContent: 'space-between', textAlign: 'left', gap: 8 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.nume || u.username || u.email}<small style={{ display: 'block', color: 'var(--slate)' }}>{u.semnatura?.functie || 'fără funcție setată'}</small></span>
                  <i className="ti ti-pencil" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {semnForm && (() => {
        const cp = casute.find(c => c.id === semnForm.previzCasuta) || casute[0]
        const set = (k, v) => setSemnForm(f => ({ ...f, [k]: v }))
        return (
          <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setSemnForm(null)}>
            <div className="modal-box">
              <div className="modal-head"><h3>Semnătură · {useri.find(u => u.id === semnForm.uid)?.nume || 'persoană'}</h3><button className="modal-close" onClick={() => setSemnForm(null)}><i className="ti ti-x" /></button></div>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-group full"><label>Nume în semnătură</label><input value={semnForm.nume} onChange={e => set('nume', e.target.value)} /></div>
                  <div className="form-group full"><label>Funcție</label><input value={semnForm.functie} onChange={e => set('functie', e.target.value)} placeholder="ex. Administrator" /></div>
                  <div className="form-group"><label>Telefon</label><input value={semnForm.telefon} onChange={e => set('telefon', e.target.value)} placeholder="+40 7xx xxx xxx" /></div>
                  <div className="form-group"><label>Site</label><input value={semnForm.site} onChange={e => set('site', e.target.value)} placeholder="www.rentis.ro" /></div>
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--slate)', textTransform: 'uppercase', letterSpacing: .4, margin: '14px 0 6px', display: 'flex', alignItems: 'center', gap: 8 }}>
                  Previzualizare
                  {casute.length > 1 && <select value={cp?.id} onChange={e => set('previzCasuta', e.target.value)} style={{ fontSize: 12, textTransform: 'none' }}>{casute.map(c => <option key={c.id} value={c.id}>{c.adresa}</option>)}</select>}
                </div>
                <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 14, background: '#fff' }}
                  dangerouslySetInnerHTML={{ __html: semnaturaHtml({ semn: semnForm, adresa: cp?.adresa || '', logoSrc: cp?.logo || '' }) }} />
                <div style={{ fontSize: 12, color: 'var(--slate)', marginTop: 6 }}>Adresa de e-mail din cartonaș este cea a căsuței de pe care se trimite.</div>
              </div>
              <div className="modal-footer">
                <button className="btn btn-ghost" onClick={() => setSemnForm(null)}>Anulează</button>
                <button className="btn btn-primary" onClick={salveazaSemn} disabled={saving}><i className="ti ti-device-floppy" /> {saving ? 'Se salvează…' : 'Salvează'}</button>
              </div>
            </div>
          </div>
        )
      })()}

      {form && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setForm(null)}>
          <div className="modal-box">
            <div className="modal-head">
              <h3>{form.id ? 'Editează adresa' : 'Adresă nouă'}</h3>
              <button className="modal-close" onClick={() => setForm(null)}><i className="ti ti-x" /></button>
            </div>
            <div className="modal-body">
              <div className="form-grid">
                <div className="form-group full"><label>Adresa de e-mail *</label>
                  <input value={form.adresa} onChange={e => setForm(f => ({ ...f, adresa: e.target.value }))} placeholder="office@rentis.ro" disabled={!!form.id} /></div>
                <div className="form-group full"><label>Nume afișat (apare ca expeditor)</label>
                  <input value={form.nume} onChange={e => setForm(f => ({ ...f, nume: e.target.value }))} placeholder="Rentis Office" /></div>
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
