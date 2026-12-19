import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import {
  getCasute, getMesajeCasuta, getMetaConversatii, getSarcini, getClienti, getFurnizori, getFacturiUtilitati, getComunicari, getIndexuriPrimite,
  getEmailuriClient, getNoteClient, addNota, getNoteFurnizor, addNotaFurnizor,
} from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import { seMatchFurnizor } from '../services/frecventaFacturi'
import { SceletLista } from '../../../shared/components/Schelet'

// Comunicare → Clienți / Furnizori: tot ce s-a întâmplat cu un client sau furnizor, într-o singură cronologie
// (e-mailuri primite și trimise, trimiteri din aplicație, indexuri primite din portal, facturi, note interne).
const sec = (t) => t?.seconds ?? t?._seconds ?? 0
const ms = (t) => (typeof t === 'string' ? (Date.parse(t) || 0) : sec(t) * 1000)
const norm = (s) => String(s || '').trim().toLowerCase()
const dataTxt = (t) => t ? new Date(t).toLocaleString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'
const adreseMesaj = (m) => [m.de?.adresa, ...(m.catre || []).map(x => x?.adresa), ...(m.cc || []).map(x => x?.adresa)].map(norm).filter(Boolean)
const domeniu = (a) => a.split('@')[1] || ''

const ICON = { 'email-in': 'ti-mail-down', 'email-out': 'ti-mail-forward', trimis: 'ti-send', sarcina: 'ti-checklist', portal: 'ti-gauge', factura: 'ti-file-invoice', nota: 'ti-pencil' }
const ETICHETA = { 'email-in': 'E-mail primit', 'email-out': 'E-mail trimis', trimis: 'Trimis din aplicație', sarcina: 'Sarcină', portal: 'Din portal', factura: 'Factură', nota: 'Notă internă' }

export default function Conversatii({ tip, incorporat = false, idInitial = null }) {
  const toast = useToast()
  const navigate = useNavigate()
  const idDorit = idInitial || useLocation().state?.id
  const { user } = useAuth()
  const clienti = tip === 'clienti'
  const [entitati, setEntitati] = useState([])
  const [mesaje, setMesaje] = useState([])
  const [legaturi, setLegaturi] = useState(new Map()) // conversație → legătură aleasă manual în E-mail
  const [comunicari, setComunicari] = useState([])
  const [indexuri, setIndexuri] = useState([])
  const [facturi, setFacturi] = useState([])
  const [sarcini, setSarcini] = useState([])
  const [sel, setSel] = useState(null)
  const [detaliu, setDetaliu] = useState({ emailuri: [], note: [] })
  const [cauta, setCauta] = useState('')
  const [nota, setNota] = useState('')
  const [incarc, setIncarc] = useState(true)
  const [mobil, setMobil] = useState(() => window.innerWidth <= 768)
  useEffect(() => { const h = () => setMobil(window.innerWidth <= 768); window.addEventListener('resize', h); return () => window.removeEventListener('resize', h) }, [])

  useEffect(() => {
    setSel(null); setIncarc(true)
    ;(async () => {
      try {
        getSarcini().then(setSarcini).catch(() => {})
        const [lista, casute] = await Promise.all([clienti ? getClienti() : getFurnizori(), getCasute().catch(() => [])])
        const ord = lista.filter(x => x.activ !== false).sort((a, b) => String(a.nume).localeCompare(String(b.nume)))
        setEntitati(ord)
        if (idDorit) setSel(ord.find(x => x.id === idDorit) || null)
        const grupuri = await Promise.all(casute.filter(c => c.activ !== false).map(c => getMesajeCasuta(c.id).catch(() => [])))
        setMesaje(grupuri.flat().filter(m => !m.sters))
        const metas = await Promise.all(casute.filter(c => c.activ !== false).map(c => getMetaConversatii(c.id).catch(() => new Map())))
        setLegaturi(new Map(metas.flatMap(m => [...m.entries()].filter(([, v]) => v.legat).map(([k, v]) => [k, v.legat]))))
        if (clienti) { const [c, i] = await Promise.all([getComunicari().catch(() => []), getIndexuriPrimite().catch(() => [])]); setComunicari(c); setIndexuri(i) }
        else setFacturi(await getFacturiUtilitati().catch(() => []))
      } catch (e) { toast(mesajEroare(e, 'Încărcare'), 'error') }
      setIncarc(false)
    })()
  }, [tip])

  // adrese / domenii după care recunoaștem mesajele unui client sau furnizor
  const adreseDe = (e) => clienti
    ? [e.email, ...(e.emailuri || []).map(x => x.adresa)].map(norm).filter(a => a.includes('@'))
    : []
  const domeniiDe = (e) => clienti ? [] : (e.domenii || []).map(norm).filter(Boolean)
  const mesajeEntitate = (e) => {
    const ad = new Set(adreseDe(e)), dom = domeniiDe(e)
    const legat = (m) => { const l = legaturi.get(m.conversatieId || m.id); return !!l && l.id === e.id && l.tip === (clienti ? 'client' : 'furnizor') }
    return mesaje.filter(m => legat(m) || adreseMesaj(m).some(a => ad.has(a) || dom.some(d => domeniu(a) === d || domeniu(a).endsWith('.' + d))))
  }

  // ultima activitate pe e-mail → ordinea în listă
  const ultimaActivitate = useMemo(() => {
    const r = new Map()
    for (const e of entitati) { const l = mesajeEntitate(e); if (l.length) r.set(e.id, Math.max(...l.map(m => sec(m.data)))) }
    return r
  }, [entitati, mesaje, legaturi])
  const listaVizibila = useMemo(() => {
    const q = norm(cauta)
    return entitati.filter(e => !q || norm(e.nume).includes(q))
      .sort((a, b) => (ultimaActivitate.get(b.id) || 0) - (ultimaActivitate.get(a.id) || 0) || String(a.nume).localeCompare(String(b.nume)))
  }, [entitati, cauta, ultimaActivitate])

  const incarcaDetaliu = async (e) => {
    try {
      if (clienti) { const [emailuri, note] = await Promise.all([getEmailuriClient(e.id), getNoteClient(e.id)]); setDetaliu({ emailuri, note }) }
      else setDetaliu({ emailuri: [], note: await getNoteFurnizor(e.id) })
    } catch (er) { toast(mesajEroare(er, 'Încărcare conversație'), 'error') }
  }
  useEffect(() => { if (sel) { setDetaliu({ emailuri: [], note: [] }); incarcaDetaliu(sel) } }, [sel?.id])

  const cronologie = useMemo(() => {
    if (!sel) return []
    const ev = []
    for (const m of mesajeEntitate(sel)) ev.push({ t: sec(m.data) * 1000, tip: m.directie === 'out' ? 'email-out' : 'email-in', titlu: m.subiect || '(fără subiect)', text: m.text, meta: m.directie === 'out' ? `către ${(m.catre || []).map(x => x.adresa).join(', ')}` : `de la ${m.de?.adresa || ''}` })
    for (const x of detaliu.emailuri) ev.push({ t: ms(x.trimisLa), tip: 'email-out', titlu: x.subiect || 'E-mail', text: x.mesaj, meta: `${x.stare === 'esuat' ? 'EȘUAT · ' : ''}către ${x.toEmail || ''}` })
    for (const n of detaliu.note) ev.push({ t: ms(n.creatLa), tip: 'nota', titlu: 'Notă', text: n.text, meta: n.autor })
    if (clienti) {
      const nume = norm(sel.nume)
      for (const c of comunicari) if (c.clientId === sel.id || (nume && norm(c.clientNume) === nume)) ev.push({ t: ms(c.trimisLa), tip: 'trimis', titlu: `${c.tip || 'Trimitere'}${c.canal ? ' · ' + c.canal : ''}`, text: c.subiect, meta: c.trimisde })
      for (const i of indexuri) if (i.clientId === sel.id || (sel.spatiuId && i.spatiuId === sel.spatiuId)) ev.push({ t: ms(i.dataTrimis), tip: 'portal', titlu: `Index trimis din portal${i.indexNou != null ? ': ' + i.indexNou : ''}`, text: i.status ? `Stare: ${i.status}` : '', meta: i.contorDenumire || i.denumire || '' })
    } else {
      for (const f of facturi) if (seMatchFurnizor(sel.nume, f.furnizor)) ev.push({ t: ms(f.dataEmitere) || ms(f.creatLa), tip: 'factura', titlu: `Factură ${f.serie || ''} ${f.nrFactura || ''}`.trim(), text: `${Number(f.totalCuTva || 0).toLocaleString('ro-RO', { minimumFractionDigits: 2 })} lei${f.scadenta ? ' · scadentă ' + f.scadenta : ''}${f.plata ? ' · plătită' : ''}`, meta: f.codClient || '' })
    }
    for (const s of sarcini) if (s.legat?.id === sel.id && s.legat?.tip === (clienti ? 'client' : 'furnizor')) ev.push({ t: sec(s.creatLa) * 1000, tip: 'sarcina', titlu: s.titlu, text: `${{ de_facut: 'De făcut', lucru: 'În lucru', gata: 'Gata' }[s.stare] || s.stare} · ${s.atribuit?.nume || 'neatribuită'}${s.termen ? ' · termen ' + s.termen.split('-').reverse().join('.') : ''}`, meta: '' })
    return ev.sort((a, b) => b.t - a.t)
  }, [sel, mesaje, legaturi, detaliu, comunicari, indexuri, facturi, sarcini])

  const adaugaNota = async () => {
    if (!nota.trim() || !sel) return
    try {
      if (clienti) await addNota(sel.id, nota.trim(), user?.email || '')
      else await addNotaFurnizor(sel.id, nota.trim(), user?.email || '')
      setNota(''); incarcaDetaliu(sel)
    } catch (e) { toast(mesajEroare(e, 'Nota nu a putut fi salvată'), 'error') }
  }
  const mesajNou = () => {
    const a = clienti ? adreseDe(sel)[0] : ''
    navigate('/comunicare', { state: { catre: a || ' ' } })
  }

  const lista = (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: 10, borderBottom: '1px solid var(--border)' }}>
        <input value={cauta} onChange={e => setCauta(e.target.value)} placeholder={clienti ? 'Caută client…' : 'Caută furnizor…'} style={{ width: '100%' }} />
      </div>
      <div style={{ maxHeight: mobil ? undefined : 'calc(100vh - 230px)', overflowY: 'auto' }}>
        {incarc ? <SceletLista />
          : listaVizibila.length === 0 ? <div style={{ padding: 20, color: 'var(--slate)' }}>Niciun rezultat.</div>
          : listaVizibila.map(e => {
            const ult = ultimaActivitate.get(e.id)
            return (
              <div key={e.id} onClick={() => setSel(e)} style={{ padding: '10px 14px', cursor: 'pointer', borderBottom: '1px solid var(--border)', background: sel?.id === e.id ? 'var(--blue-light, #E4E8F2)' : '#fff' }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{e.nume}</div>
                <div style={{ fontSize: 11, color: 'var(--slate)' }}>{ult ? `Ultimul e-mail: ${dataTxt(ult * 1000)}` : 'Fără e-mailuri'}</div>
              </div>
            )
          })}
      </div>
    </div>
  )

  const fara = sel && !adreseDe(sel).length && !domeniiDe(sel).length
  const panou = !sel ? (
    <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--slate)' }}>
      <i className={`ti ${clienti ? 'ti-users' : 'ti-truck-delivery'}`} style={{ fontSize: 36, color: 'var(--gold)' }} />
      <p style={{ marginTop: 8 }}>Alege {clienti ? 'un client' : 'un furnizor'} din listă ca să vezi toată comunicarea.</p>
    </div>
  ) : (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
        {mobil && <button className="btn btn-ghost btn-sm" onClick={() => setSel(null)}><i className="ti ti-arrow-left" /></button>}
        <div style={{ flex: 1, minWidth: 140 }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{sel.nume}</div>
          <div style={{ fontSize: 12, color: 'var(--slate)' }}>{clienti ? adreseDe(sel).join(', ') : domeniiDe(sel).join(', ')}</div>
        </div>
        {clienti && <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/clienti/${sel.id}`)}><i className="ti ti-user" /> Fișa clientului</button>}
        {clienti && <button className="btn btn-primary btn-sm" onClick={mesajNou}><i className="ti ti-pencil-plus" /> Mesaj nou</button>}
      </div>
      {fara && <div className="alert alert-info" style={{ marginBottom: 12 }}><i className="ti ti-info-circle" /><span>{clienti ? 'Clientul nu are adresă de e-mail: mesajele nu pot fi legate automat.' : 'Furnizorul nu are domenii de e-mail: mesajele nu pot fi legate automat (se adaugă în Administrare → Furnizori).'}</span></div>}
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <textarea style={{ flex: 1, minHeight: 48 }} placeholder="Notă internă…" value={nota} onChange={e => setNota(e.target.value)} />
        <button className="btn btn-ghost" style={{ alignSelf: 'flex-end' }} onClick={adaugaNota}><i className="ti ti-send" /></button>
      </div>
      {cronologie.length === 0 ? <div style={{ color: 'var(--slate)', fontSize: 13 }}>Nicio comunicare înregistrată încă.</div>
        : cronologie.map((e, i) => (
          <div key={i} style={{ display: 'flex', gap: 10, padding: '10px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
            <i className={`ti ${ICON[e.tip]}`} style={{ fontSize: 18, color: e.tip === 'nota' ? 'var(--gold)' : 'var(--blue)', marginTop: 2 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, color: 'var(--slate)' }}>{ETICHETA[e.tip]} · {dataTxt(e.t)}{e.meta ? ` · ${e.meta}` : ''}</div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{e.titlu}</div>
              {e.text && <div style={{ fontSize: 13, whiteSpace: 'pre-wrap', color: '#333', overflow: 'hidden', maxHeight: 90 }}>{String(e.text).slice(0, 400)}</div>}
            </div>
          </div>
        ))}
    </div>
  )

  const corp = mobil ? (sel ? panou : lista) : <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 16, alignItems: 'start' }}>{lista}{panou}</div>
  if (incorporat) return corp // folosit în pagina E-mail (filele Clienți / Furnizori)
  return (
    <>
      <Topbar title={clienti ? 'Comunicare cu clienții' : 'Comunicare cu furnizorii'} subtitle="E-mailuri, trimiteri, portal, facturi și note într-un singur loc" />
      <div className="content">{corp}</div>
    </>
  )
}
