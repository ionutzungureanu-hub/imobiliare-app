import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { useImobile } from '../../../shared/hooks/useImobile'
import {
  getSarcini, saveSarcina, deleteSarcina, getComentariiSarcina, addComentariuSarcina, addNotificare, getNotificari, marcheazaNotificari,
  getDirector, getClienti, getFurnizori,
} from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import { mentiuniDin } from '../../../shared/utils/mentiuni'
import { confirma } from '../../../shared/components/Confirmare'
import { SceletLista } from '../../../shared/components/Schelet'

const STARI = { de_facut: 'De făcut', lucru: 'În lucru', gata: 'Gata' }
const CULOARE = { de_facut: 'badge-blue', lucru: 'badge-amber', gata: 'badge-green' }
const azi = () => new Date().toISOString().slice(0, 10)
const zi = (d) => d ? d.split('-').reverse().join('.') : ''
const sec = (t) => t?.seconds ?? t?._seconds ?? 0

// Date comune: colegi, clienți, furnizori, imobile + numele meu
export function useContextSarcini() {
  const { user } = useAuth()
  const { imobile } = useImobile()
  const [director, setDirector] = useState([])
  const [clienti, setClienti] = useState([])
  const [furnizori, setFurnizori] = useState([])
  useEffect(() => {
    getDirector().then(setDirector).catch(() => {}); getClienti().then(setClienti).catch(() => {}); getFurnizori().then(setFurnizori).catch(() => {})
  }, [])
  const myName = director.find(d => d.id === user?.uid)?.nume || (user?.email || '').split('@')[0]
  const colegi = director.some(d => d.id === user?.uid) ? director : [...director, { id: user?.uid, nume: myName }]
  return { director: colegi, clienti, furnizori, imobile, myUid: user?.uid, myName }
}

// ── formular / detaliu sarcină (cu comentarii) ──────────────────────────
export function FormSarcina({ init, onClose, onSalvat, onSterge, ctx }) {
  const toast = useToast()
  const navigate = useNavigate()
  const { director, clienti, furnizori, imobile, myUid, myName } = ctx
  const [f, setF] = useState({ titlu: '', descriere: '', atribuit: null, termen: '', stare: 'de_facut', legat: null, imobilId: '', legatEmail: null, ...init })
  const [legTxt, setLegTxt] = useState('')
  const [coment, setComent] = useState([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const optiuni = useMemo(() => [...clienti.map(c => ({ e: `Client: ${c.nume}`, tip: 'client', id: c.id, nume: c.nume })), ...furnizori.map(x => ({ e: `Furnizor: ${x.nume}`, tip: 'furnizor', id: x.id, nume: x.nume }))], [clienti, furnizori])
  const incarcaComent = () => f.id && getComentariiSarcina(f.id).then(setComent).catch(() => {})
  useEffect(() => { incarcaComent() }, [f.id])

  const notifica = async (pentruUid, textN, sarcinaId) => {
    if (!pentruUid || pentruUid === myUid) return
    try { await addNotificare({ pentruUid, text: textN, link: `/sarcini?id=${sarcinaId}`, deNume: myName }) } catch (e) { console.warn('notificare', e) }
  }
  const salveaza = async () => {
    if (!f.titlu.trim()) return toast('Scrie titlul sarcinii.', 'error')
    setBusy(true)
    try {
      const { id: _i, creatLa: _c, creatDe: _d, actualizatLa: _a, ...rest } = f
      const id = await saveSarcina({ ...(f.id ? { id: f.id } : {}), ...rest, titlu: f.titlu.trim() })
      if (f.atribuit?.uid && f.atribuit.uid !== init?.atribuit?.uid) await notifica(f.atribuit.uid, `${myName} ți-a atribuit sarcina „${f.titlu.trim()}”`, id)
      toast('Sarcină salvată.'); onSalvat?.(id)
    } catch (e) { toast(mesajEroare(e, 'Sarcina nu a putut fi salvată'), 'error') }
    setBusy(false)
  }
  const adaugaComent = async () => {
    if (!text.trim() || !f.id) return
    try {
      await addComentariuSarcina(f.id, text.trim(), myName)
      const men = new Set(mentiuniDin(text, director, myUid))
      if (f.atribuit?.uid && f.atribuit.uid !== myUid) men.add(f.atribuit.uid)
      for (const uid of men) await notifica(uid, `${myName} a comentat la „${f.titlu}”: ${text.trim().slice(0, 80)}`, f.id)
      setText(''); incarcaComent()
    } catch (e) { toast(mesajEroare(e, 'Comentariul nu a fost salvat'), 'error') }
  }
  const alegeLeg = (v) => { setLegTxt(v); const o = optiuni.find(x => x.e === v); if (o) { set('legat', { tip: o.tip, id: o.id, nume: o.nume }); setLegTxt('') } }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-box" style={{ maxWidth: 640 }}>
        <div className="modal-head"><h3>{f.id ? 'Sarcină' : 'Sarcină nouă'}</h3><button className="modal-close" onClick={onClose}><i className="ti ti-x" /></button></div>
        <div className="modal-body">
          <div className="form-grid">
            <div className="form-group full"><label>Titlu *</label><input value={f.titlu} onChange={e => set('titlu', e.target.value)} autoFocus /></div>
            <div className="form-group full"><label>Descriere</label><textarea rows={3} value={f.descriere} onChange={e => set('descriere', e.target.value)} /></div>
            <div className="form-group"><label>Atribuit</label>
              <select value={f.atribuit?.uid || ''} onChange={e => { const d = director.find(x => x.id === e.target.value); set('atribuit', d ? { uid: d.id, nume: d.nume } : null) }}>
                <option value="">— nimeni —</option>{director.map(d => <option key={d.id} value={d.id}>{d.nume}{d.id === myUid ? ' (eu)' : ''}</option>)}</select></div>
            <div className="form-group"><label>Termen</label><input type="date" value={f.termen || ''} onChange={e => set('termen', e.target.value)} /></div>
            <div className="form-group"><label>Stare</label>
              <select value={f.stare} onChange={e => set('stare', e.target.value)}>{Object.entries(STARI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div className="form-group"><label>Imobil (restrânge cine vede sarcina)</label>
              <select value={f.imobilId || ''} onChange={e => set('imobilId', e.target.value)}>
                <option value="">Toată echipa</option>{imobile.map(i => <option key={i.id} value={i.id}>{i.denumire || i.nume}</option>)}</select></div>
            <div className="form-group full"><label>Legată de</label>
              {f.legat ? <span className="badge badge-blue">{f.legat.tip === 'furnizor' ? 'Furnizor' : 'Client'}: {f.legat.nume} <button onClick={() => set('legat', null)} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}><i className="ti ti-x" /></button></span>
                : <><input list="legaturi-sarcina" value={legTxt} onChange={e => alegeLeg(e.target.value)} placeholder="Caută client sau furnizor…" />
                  <datalist id="legaturi-sarcina">{optiuni.map(o => <option key={o.e} value={o.e} />)}</datalist></>}
              {f.legatEmail && <div style={{ marginTop: 6 }}><button className="btn btn-ghost btn-sm" onClick={() => navigate(`/comunicare?casuta=${f.legatEmail.casutaId}&conv=${encodeURIComponent(f.legatEmail.convId)}`)}><i className="ti ti-mail" /> Conversația: {f.legatEmail.subiect}</button></div>}
            </div>
          </div>
          {f.id && (
            <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}><i className="ti ti-message-2" /> Comentarii</div>
              {coment.map(c => <div key={c.id} style={{ fontSize: 13, marginBottom: 6 }}><strong>{c.autorNume}</strong> <span style={{ color: 'var(--slate)', fontSize: 11 }}>{new Date(sec(c.creatLa) * 1000 || Date.now()).toLocaleString('ro-RO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span><div style={{ whiteSpace: 'pre-wrap' }}>{c.text}</div></div>)}
              <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
                <textarea rows={2} value={text} onChange={e => setText(e.target.value)} placeholder="Comentariu… (scrie @Nume ca să notifici un coleg)" style={{ flex: 1 }} />
                <select value="" onChange={e => { if (e.target.value) setText(t => `${t}${t && !t.endsWith(' ') ? ' ' : ''}@${e.target.value} `) }} style={{ width: 110 }}>
                  <option value="">@ coleg</option>{director.filter(d => d.id !== myUid).map(d => <option key={d.id} value={d.nume}>{d.nume}</option>)}</select>
                <button className="btn btn-ghost" onClick={adaugaComent}><i className="ti ti-send" /></button>
              </div>
            </div>
          )}
        </div>
        <div className="modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: 12 }}>
          {onSterge && <button className="btn btn-danger" style={{ marginRight: 'auto' }} onClick={onSterge}><i className="ti ti-trash" /> Șterge</button>}
          <button className="btn btn-ghost" onClick={onClose}>Închide</button>
          <button className="btn btn-primary" onClick={salveaza} disabled={busy}><i className="ti ti-check" /> {busy ? 'Se salvează…' : 'Salvează'}</button>
        </div>
      </div>
    </div>
  )
}

// ── pagina Sarcini ──────────────────────────────────────────────────────
export default function Sarcini() {
  const toast = useToast()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const ctx = useContextSarcini()
  const { isAdmin, user } = useAuth()
  const [lista, setLista] = useState([])
  const [notif, setNotif] = useState([])
  const [incarc, setIncarc] = useState(true)
  const [vedere, setVedere] = useState('mele')   // mele | toate | create
  const [stareF, setStareF] = useState('deschise') // deschise | gata | toate
  const [cauta, setCauta] = useState('')
  const [form, setForm] = useState(null)

  const incarca = async () => {
    try { const [s, n] = await Promise.all([getSarcini(), getNotificari().catch(() => [])]); setLista(s); setNotif(n) }
    catch (e) { toast(mesajEroare(e, 'Încărcare sarcini'), 'error') }
    setIncarc(false)
  }
  useEffect(() => { incarca() }, [])
  useEffect(() => { // „Sarcină nouă” din căutarea globală: /sarcini?nou=1
    if (params.get('nou')) { setForm({}); setParams({}, { replace: true }) }
  }, [params])
  useEffect(() => { // deschidere directă din notificare: /sarcini?id=…
    const id = params.get('id')
    if (id && lista.length) { const s = lista.find(x => x.id === id); if (s) setForm(s); setParams({}, { replace: true }) }
  }, [lista, params])

  const vizibile = useMemo(() => {
    const q = cauta.trim().toLowerCase(), t = azi()
    return lista.filter(s => {
      if (vedere === 'mele' && s.atribuit?.uid !== user?.uid) return false
      if (vedere === 'create' && s.creatDe !== user?.uid) return false
      if (stareF === 'deschise' ? s.stare === 'gata' : (stareF === 'gata' && s.stare !== 'gata')) return false
      return !q || [s.titlu, s.descriere, s.legat?.nume, s.atribuit?.nume].join(' ').toLowerCase().includes(q)
    }).sort((a, b) => {
      const ia = a.termen && a.termen < t && a.stare !== 'gata' ? 0 : 1, ib = b.termen && b.termen < t && b.stare !== 'gata' ? 0 : 1
      return ia - ib || (a.termen || '9999').localeCompare(b.termen || '9999') || sec(b.creatLa) - sec(a.creatLa)
    })
  }, [lista, vedere, stareF, cauta, user?.uid])

  const bifeaza = async (s) => {
    const stare = s.stare === 'gata' ? 'de_facut' : 'gata'
    setLista(l => l.map(x => x.id === s.id ? { ...x, stare } : x))
    try { await saveSarcina({ id: s.id, stare }) } catch (e) { toast(mesajEroare(e, 'Modificare'), 'error'); incarca() }
  }
  const sterge = async (s) => {
    if (!(await confirma(`Ștergi sarcina „${s.titlu}”?`))) return
    try { await deleteSarcina(s.id); setForm(null); incarca() } catch (e) { toast(mesajEroare(e, 'Ștergere'), 'error') }
  }
  const deschideNotif = async (n) => {
    try { await marcheazaNotificari([n.id]) } catch { /* ignorat */ }
    setNotif(l => l.filter(x => x.id !== n.id))
    if (n.link?.startsWith('/sarcini')) { const id = new URLSearchParams(n.link.split('?')[1] || '').get('id'); const s = lista.find(x => x.id === id); if (s) setForm(s) } else if (n.link) navigate(n.link)
  }

  return (
    <>
      <Topbar title="Sarcini" subtitle="Ce are de făcut echipa">
        <button className="btn btn-primary" onClick={() => setForm({})}><i className="ti ti-plus" /> Sarcină nouă</button>
      </Topbar>
      <div className="content">
        {notif.length > 0 && (
          <div className="card" style={{ padding: 12, marginBottom: 14, background: '#FFFBEF' }}>
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
              <strong style={{ flex: 1, fontSize: 13 }}><i className="ti ti-bell" /> Notificări ({notif.length})</strong>
              <button className="btn btn-ghost btn-sm" onClick={async () => { await marcheazaNotificari(notif.map(n => n.id)).catch(() => {}); setNotif([]) }}>Marchează toate citite</button>
            </div>
            {notif.map(n => (
              <div key={n.id} onClick={() => deschideNotif(n)} style={{ padding: '6px 0', borderTop: '1px solid var(--border)', fontSize: 13, cursor: 'pointer' }}>
                {n.text} <span style={{ color: 'var(--slate)', fontSize: 11 }}>· {new Date(sec(n.creatLa) * 1000).toLocaleString('ro-RO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
          <select value={vedere} onChange={e => setVedere(e.target.value)}><option value="mele">Ale mele</option><option value="toate">Ale echipei</option><option value="create">Create de mine</option></select>
          <select value={stareF} onChange={e => setStareF(e.target.value)}><option value="deschise">Deschise</option><option value="gata">Terminate</option><option value="toate">Toate</option></select>
          <input value={cauta} onChange={e => setCauta(e.target.value)} placeholder="Caută…" style={{ flex: 1, minWidth: 160 }} />
        </div>
        <div className="card" style={{ padding: 0 }}>
          {incarc ? <SceletLista />
            : vizibile.length === 0 ? <p style={{ padding: 24, textAlign: 'center', color: 'var(--slate)' }}>{vedere === 'mele' ? 'Nu ai sarcini deschise.' : 'Nicio sarcină.'}</p>
            : vizibile.map(s => {
              const tarziu = s.termen && s.termen < azi() && s.stare !== 'gata'
              return (
                <div key={s.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid var(--border)' }}>
                  <input type="checkbox" checked={s.stare === 'gata'} onChange={() => bifeaza(s)} title="Marchează terminată" />
                  <div onClick={() => setForm(s)} style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}>
                    <div style={{ fontWeight: 600, fontSize: 14, textDecoration: s.stare === 'gata' ? 'line-through' : 'none', color: s.stare === 'gata' ? 'var(--slate)' : 'inherit' }}>{s.titlu}</div>
                    <div style={{ fontSize: 12, color: 'var(--slate)', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      {s.legat && <span className="badge badge-blue" style={{ fontSize: 10 }}>{s.legat.nume}</span>}
                      {s.legatEmail && <i className="ti ti-mail" title="Legată de o conversație" />}
                      {s.imobilId && <i className="ti ti-lock" title="Vizibilă doar celor cu acces la imobil" />}
                      <span>{s.atribuit?.nume || 'neatribuită'}</span>
                    </div>
                  </div>
                  <span className={`badge ${CULOARE[s.stare] || 'badge-gray'}`} style={{ fontSize: 10 }}>{STARI[s.stare] || s.stare}</span>
                  {s.termen && <span style={{ fontSize: 12, fontWeight: tarziu ? 700 : 400, color: tarziu ? 'var(--red)' : 'var(--slate)', whiteSpace: 'nowrap' }}>{zi(s.termen)}</span>}
                </div>
              )
            })}
        </div>
      </div>
      {form && <FormSarcina key={form.id || 'nou'} init={form} ctx={ctx} onClose={() => setForm(null)} onSalvat={() => { setForm(null); incarca() }} onSterge={form.id && (isAdmin || form.creatDe === user?.uid) ? () => sterge(form) : null} />}
    </>
  )
}
