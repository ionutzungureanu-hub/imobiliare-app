import { useEffect, useState } from 'react'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { getCasute, getUsers, saveCasuta, deleteCasuta, setAccesCasuta } from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'

const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/
const gol = () => ({ adresa: '', nume: '' })

// Administrare → Adrese e-mail: adresele din Comunicare și cine le poate vedea (stabilit doar de administrator)
export default function AdreseEmail() {
  const toast = useToast()
  const [casute, setCasute] = useState([])
  const [useri, setUseri] = useState([])
  const [incarc, setIncarc] = useState(true)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)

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
    if (!confirm(`Ștergi adresa ${c.adresa} din aplicație? Mesajele salvate rămân în baza de date, dar nu vor mai fi vizibile.`)) return
    try { await deleteCasuta(c.id); toast('Adresa a fost ștearsă'); await incarca() }
    catch (e) { toast(mesajEroare(e, 'Ștergere adresă'), 'error') }
  }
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
        {incarc ? <p style={{ color: 'var(--slate)' }}>Se încarcă…</p> : casute.length === 0 ? (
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
      </div>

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
