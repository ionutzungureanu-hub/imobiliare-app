import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Taburi from '../../../shared/components/Taburi'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { updateImobil, addNotificare, getMetaConversatii, saveMetaConversatie, getComentariiEmail, addComentariuEmail, getDirector, getEtichetePosibile, saveEtichetePosibile, getCasute, getMesajeCasuta, marcheazaMesajCitit, getClienti, mutaInCos, restaureazaDinCos, getDocumente, getDocumenteEntitate, getDocumenteFurnizoriToate, getEntitatiEmitente, getFurnizori, addDocument, addDocumentEntitate, addDocumentFurnizor } from '../../../shared/firebase/firestore'
import { trimiteMesajCasuta, urlAtasament, fisierBase64, stergeDefinitiv, copiazaInArhiva } from '../../../shared/services/casuteService'
import { mesajEroare } from '../../../shared/utils/eroare'
import { mentiuniDin } from '../../../shared/utils/mentiuni'
import { FormSarcina } from './Sarcini'
import Conversatii from './Conversatii'
import { useImobile } from '../../../shared/hooks/useImobile'
import { confirma } from '../../../shared/components/Confirmare'
import { SceletLista } from '../../../shared/components/Schelet'

const MAX_ATAS = 3_000_000
// Atașamentele pot fi fișiere locale ({nume, tip, base64}) sau documente din Arhivă ({docId, nume, marime})
const dimensiune = (l) => l.reduce((t, f) => t + (f.docId ? (f.marime || 0) : f.base64.length * 0.75), 0)
const cuAtasamente = (l) => ({ atasamente: l.filter(f => !f.docId), docuri: l.filter(f => f.docId).map(f => f.docId) })
const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/
const useMobil = () => {
  const [m, setM] = useState(() => window.innerWidth <= 768)
  useEffect(() => { const h = () => setM(window.innerWidth <= 768); window.addEventListener('resize', h); return () => window.removeEventListener('resize', h) }, [])
  return m
}
// mesajele mai vechi au data salvată ca obiect {_seconds}; cele noi ca Timestamp
const sec = (t) => t?.seconds ?? t?._seconds ?? 0
const ms = (m) => sec(m?.data) * 1000
const dataLunga = (m) => new Date(ms(m)).toLocaleString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const dataScurta = (m) => {
  const d = new Date(ms(m)), azi = new Date()
  return d.toDateString() === azi.toDateString() ? d.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit' })
}
const marime = (b) => b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`
const numeP = (p) => (p?.nume || p?.adresa || '—')
const listaAdrese = (t) => [...new Set(String(t || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))]
export const ETICHETE_IMPLICITE = ['Chirii', 'Utilități', 'Contracte', 'Reparații', 'Facturi', 'Altele']
const STARI = { nou: 'Nou', lucru: 'În lucru', rezolvat: 'Rezolvat' }
const CULOARE_STARE = { nou: 'badge-blue', lucru: 'badge-amber', rezolvat: 'badge-green' }
const initiala = (n) => String(n || '?').trim().charAt(0).toUpperCase()
const reSubiect = (s) => /^\s*re\s*:/i.test(s) ? s : `Re: ${s}`

export default function Comunicare() {
  const toast = useToast()
  const { isAdmin } = useAuth()
  const mobil = useMobil()
  const [casute, setCasute] = useState([])
  const [casutaId, setCasutaId] = useState(null)
  const [mesaje, setMesaje] = useState([])
  const [incarc, setIncarc] = useState(true)
  const [sel, setSel] = useState(null)
  const [cauta, setCauta] = useState('')
  const [doarNecitite, setDoarNecitite] = useState(false)
  const [clienti, setClienti] = useState([])
  const [compune, setCompune] = useState(null)
  const [cos, setCos] = useState(false) // vizualizare Coș (doar administrator)
  const loc = useLocation(), navigate = useNavigate()
  const { user } = useAuth()
  const [meta, setMeta] = useState(new Map())          // conversație → { stare, atribuit, etichete, legat }
  const [comentarii, setComentarii] = useState([])
  const [director, setDirector] = useState([])
  const [etichetePos, setEtichetePos] = useState(ETICHETE_IMPLICITE)
  const [furnizori, setFurnizori] = useState([])
  const [fStare, setFStare] = useState('active')       // active | nou | lucru | rezolvat | toate
  const [fAtrib, setFAtrib] = useState('toate')        // toate | mine | nea
  const [fEticheta, setFEticheta] = useState('')
  const [modalEtichete, setModalEtichete] = useState(false)
  const [sarcinaNoua, setSarcinaNoua] = useState(null)
  // Vederi în aceeași pagină: adresele de e-mail (implicit) sau cronologia pe Clienți / Furnizori (?vedere=clienti&id=…)
  const prmUrl = new URLSearchParams(loc.search)
  const [vedere, setVedere] = useState(['clienti', 'furnizori'].includes(prmUrl.get('vedere')) ? prmUrl.get('vedere') : 'casuta')
  const { imobile } = useImobile()
  const numeMeu = director.find(d => d.id === user?.uid)?.nume || (user?.email || '').split('@')[0]
  useEffect(() => {
    getDirector().then(setDirector).catch(() => {})
    getEtichetePosibile().then(l => l && l.length && setEtichetePos(l)).catch(() => {})
    getFurnizori().then(setFurnizori).catch(() => {})
  }, [])
  useEffect(() => {
    if (!casutaId) return
    setMeta(new Map()); setComentarii([])
    getMetaConversatii(casutaId).then(setMeta).catch(() => {})
    getComentariiEmail(casutaId).then(setComentarii).catch(() => {})
  }, [casutaId])
  const salveazaMeta = async (convId, patch) => {
    setMeta(m => new Map(m).set(convId, { ...(m.get(convId) || {}), ...patch }))
    try { await saveMetaConversatie(casutaId, convId, patch) }
    catch (e) { toast(mesajEroare(e, 'Modificarea nu a fost salvată'), 'error'); getMetaConversatii(casutaId).then(setMeta).catch(() => {}) }
  }
  const adaugaComentariu = async (convId, text) => {
    try {
      await addComentariuEmail(casutaId, convId, text, numeMeu); setComentarii(await getComentariiEmail(casutaId))
      for (const uid of mentiuniDin(text, director, user?.uid)) {
        await addNotificare({ pentruUid: uid, text: `${numeMeu} te-a menționat într-un comentariu la „${(mesaje.find(m => (m.conversatieId || m.id) === convId)?.subiect || 'conversație')}”`, link: `/comunicare?casuta=${casutaId}&conv=${encodeURIComponent(convId)}`, deNume: numeMeu }).catch(() => {})
      }
    }
    catch (e) { toast(mesajEroare(e, 'Comentariul nu a fost salvat'), 'error') }
  }
  // „Mesaj nou” venit din Comunicare → Clienți / Furnizori: destinatarul vine precompletat
  useEffect(() => {
    const catre = loc.state?.catre
    if (catre && casutaId) { setCompune({ catre, cc: '', subiect: '', text: '', fisiere: [] }); navigate('/comunicare', { replace: true, state: null }) }
  }, [casutaId, loc.state])

  const casuta = casute.find(c => c.id === casutaId) || null

  useEffect(() => {
    (async () => {
      try {
        const c = (await getCasute()).filter(x => x.activ !== false)
        setCasute(c)
        const salvat = (() => { try { return localStorage.getItem('comunicare_casuta') } catch { return null } })()
        const prm = new URLSearchParams(window.location.search)
        setCasutaId(c.find(x => x.id === prm.get('casuta'))?.id || c.find(x => x.id === salvat)?.id || c[0]?.id || null)
        if (prm.get('conv')) setSel(prm.get('conv'))
        if (!c.length) setIncarc(false)
      } catch (e) { toast(mesajEroare(e, 'Încărcare adrese'), 'error'); setIncarc(false) }
      getClienti().then(setClienti).catch(() => {})
    })()
  }, [])

  const incarca = async (tacut = false) => {
    if (!casutaId) return
    if (!tacut) setIncarc(true)
    try { setMesaje(await getMesajeCasuta(casutaId)) }
    catch (e) { if (!tacut) toast(mesajEroare(e, 'Încărcare mesaje'), 'error') }
    setIncarc(false)
  }
  useEffect(() => { setCos(false); setSel(null); setMesaje([]); if (casutaId) { try { localStorage.setItem('comunicare_casuta', casutaId) } catch {} ; incarca() } }, [casutaId])
  useEffect(() => { // reîmprospătare automată cât timp pagina e deschisă
    if (!casutaId) return
    const t = setInterval(() => { if (!document.hidden) incarca(true) }, 60000)
    return () => clearInterval(t)
  }, [casutaId])

  useEffect(() => { setSel(null) }, [cos])
  const nrCos = useMemo(() => mesaje.filter(m => m.sters).length, [mesaje])
  const ZILE_COS = 30
  useEffect(() => { // golire automată: mesajele din coș de peste 30 de zile se șterg definitiv
    if (!cos || !isAdmin || !casutaId) return
    const lim = Date.now() - ZILE_COS * 86400000
    if (!mesaje.some(m => m.sters && sec(m.stersLa) * 1000 < lim)) return
    stergeDefinitiv({ actiune: 'expirate', casutaId }).then(() => incarca(true)).catch(() => {})
  }, [cos, casutaId, mesaje.length])

  // adresă → nume client (legătură cu clienții aplicației)
  const clientDupaAdresa = useMemo(() => {
    const m = new Map()
    clienti.forEach(c => {
      ;[c.email, ...(c.emailuri || []).map(e => e.adresa)].filter(Boolean).forEach(a => m.set(String(a).trim().toLowerCase(), c.nume))
    })
    return m
  }, [clienti])
  const clientIdDupaAdresa = useMemo(() => {
    const m = new Map()
    clienti.forEach(c => [c.email, ...(c.emailuri || []).map(e => e.adresa)].filter(Boolean).forEach(a => m.set(String(a).trim().toLowerCase(), c.id)))
    return m
  }, [clienti])
  const sugestii = useMemo(() => [...clientDupaAdresa.entries()].map(([a, n]) => ({ a, n })), [clientDupaAdresa])

  const coment = useMemo(() => { const m = new Map(); comentarii.forEach(c => (m.get(c.convId) || m.set(c.convId, []).get(c.convId)).push(c)); return m }, [comentarii])
  // o conversație „Rezolvată” redevine „Nouă” dacă primește un mesaj după rezolvare
  const stareEf = (c) => {
    const st = c.meta?.stare || 'nou'
    return st === 'rezolvat' && c.ultim.directie === 'in' && ms(c.ultim) > (c.meta?.rezolvatLa || 0) ? 'nou' : st
  }
  const conversatii = useMemo(() => {
    const g = new Map()
    mesaje.filter(m => cos ? m.sters : !m.sters).forEach(m => { const k = m.conversatieId || m.id; (g.get(k) || g.set(k, []).get(k)).push(m) })
    const q = cauta.trim().toLowerCase()
    return [...g.entries()].map(([id, msgs]) => {
      const ultim = msgs[msgs.length - 1]
      const necitite = msgs.filter(x => x.directie === 'in' && !x.citit).length
      const alt = ultim.directie === 'in' ? ultim.de : ultim.catre?.[0]
      const mt = meta.get(id) || null
      const c = { id, msgs, ultim, necitite, subiect: msgs[0].subiect || '(fără subiect)', alt, areAtas: msgs.some(x => (x.atasamente || []).length), meta: mt, comentarii: coment.get(id) || [] }
      c.stare = stareEf(c)
      return c
    }).filter(c => {
      if (doarNecitite && !c.necitite) return false
      if (!cos) {
        if (fStare === 'active' ? c.stare === 'rezolvat' : (fStare !== 'toate' && c.stare !== fStare)) return false
        if (fAtrib === 'mine' && c.meta?.atribuit?.uid !== user?.uid) return false
        if (fAtrib === 'nea' && c.meta?.atribuit) return false
        if (fEticheta && !(c.meta?.etichete || []).includes(fEticheta)) return false
      }
      return !q || [c.subiect, c.alt?.adresa, c.alt?.nume, c.meta?.legat?.nume, c.meta?.atribuit?.nume, ...(c.meta?.etichete || []), ...c.comentarii.map(x => x.text), ...c.msgs.map(x => x.text)].join(' ').toLowerCase().includes(q)
    }).sort((a, b) => ms(b.ultim) - ms(a.ultim))
  }, [mesaje, cauta, doarNecitite, cos, meta, coment, fStare, fAtrib, fEticheta])
  const conv = sel ? conversatii.find(c => c.id === sel) || null : null

  // Taste pe calculator: j/k = următoarea/precedenta, e = rezolvat, # sau Delete = Coș (administrator), Esc = ieși din selecție
  useEffect(() => {
    if (vedere !== 'casuta' || cos) return
    const h = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || compune || modalEtichete || sarcinaNoua) return
      if (e.target?.closest?.('input, textarea, select, button, [contenteditable="true"]')) return
      const i = conversatii.findIndex(c => c.id === sel)
      if (e.key === 'j' || e.key === 'k') {
        const urm = e.key === 'j' ? (i < 0 ? conversatii[0] : conversatii[i + 1]) : (i < 0 ? null : conversatii[i - 1])
        if (urm) { e.preventDefault(); deschide(urm); setTimeout(() => document.querySelector(`[data-cid="${urm.id}"]`)?.scrollIntoView({ block: 'nearest' }), 0) }
      } else if (e.key === 'e' && conv && conv.stare !== 'rezolvat') { e.preventDefault(); rezolva(conv) }
      else if ((e.key === '#' || e.key === 'Delete') && isAdmin && conv) { e.preventDefault(); mutaCosConv([conv]) }
      else if (e.key === 'Escape' && modSel) iesiSel()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const deschide = async (c) => {
    setSel(c.id)
    const noi = c.msgs.filter(m => m.directie === 'in' && !m.citit)
    if (!noi.length) return
    setMesaje(l => l.map(m => noi.some(x => x.id === m.id) ? { ...m, citit: true } : m))
    try { await Promise.all(noi.map(m => marcheazaMesajCitit(m.id))) } catch (e) { console.warn('citit', e) }
  }
  const actiuneCos = async (ids, fn, ok) => {
    try {
      await fn(ids)
      setMesaje(l => l.map(m => ids.includes(m.id) ? (ok === 'cos' ? { ...m, sters: true, stersLa: { seconds: Date.now() / 1000 }, citit: true } : { ...m, sters: false }) : m))
      setSel(null)
      toast(ok === 'cos' ? 'Mutat în Coș (se păstrează 30 de zile)' : 'Mesaj restaurat')
    } catch (e) { toast(mesajEroare(e, 'Modificare mesaj'), 'error') }
  }
  const mutaCos = (ids) => actiuneCos(ids, mutaInCos, 'cos')
  // Ștergere prin glisare (doar administrator, ecran tactil): mută în Coș și oferă „Anulează” câteva secunde
  const [anulare, setAnulare] = useState(null)
  const anulareT = useRef(null)
  const mutaCosGlisare = (c) => mutaCosConv([c])
  const mutaCosConv = async (lista) => {
    const ids = lista.flatMap(c => c.msgs.map(m => m.id))
    if (!ids.length) return
    try {
      await mutaInCos(ids)
      setMesaje(l => l.map(m => ids.includes(m.id) ? { ...m, sters: true, stersLa: { seconds: Date.now() / 1000 }, citit: true } : m))
      if (lista.some(c => c.id === sel)) setSel(null)
      clearTimeout(anulareT.current); setAnulare({ ids }); anulareT.current = setTimeout(() => setAnulare(null), 7000)
    } catch (e) { toast(mesajEroare(e, 'Ștergere'), 'error') }
  }
  const anuleazaStergere = async () => {
    const ids = anulare?.ids || []; clearTimeout(anulareT.current); setAnulare(null)
    try { await restaureazaDinCos(ids); setMesaje(l => l.map(m => ids.includes(m.id) ? { ...m, sters: false } : m)) } catch (e) { toast(mesajEroare(e, 'Restaurare'), 'error') }
  }
  const restaureaza = (ids) => actiuneCos(ids, restaureazaDinCos, 'rest')

  // Rezolvat dintr-o mișcare (glisare spre dreapta, tasta e, selecție multiplă)
  const rezolva = (c) => { salveazaMeta(c.id, { stare: 'rezolvat', rezolvatLa: Date.now() }); toast('Marcat ca rezolvat') }

  // Selecție multiplă: citit / rezolvat / ștergere (ștergerea doar administrator)
  const [modSel, setModSel] = useState(false)
  const [bifate, setBifate] = useState(() => new Set())
  const iesiSel = () => { setModSel(false); setBifate(new Set()) }
  const comutaBifa = (id) => setBifate(b => { const n = new Set(b); n.has(id) ? n.delete(id) : n.add(id); return n })
  const bifateConv = () => conversatii.filter(c => bifate.has(c.id))
  const bulkCitit = async () => {
    const noi = bifateConv().flatMap(c => c.msgs.filter(m => m.directie === 'in' && !m.citit))
    if (noi.length) {
      setMesaje(l => l.map(m => noi.some(x => x.id === m.id) ? { ...m, citit: true } : m))
      try { await Promise.all(noi.map(m => marcheazaMesajCitit(m.id))) } catch (e) { toast(mesajEroare(e, 'Marcare citit'), 'error') }
    }
    toast('Marcate ca citite'); iesiSel()
  }
  const bulkRezolvat = () => { const l = bifateConv(); l.forEach(c => salveazaMeta(c.id, { stare: 'rezolvat', rezolvatLa: Date.now() })); toast(`${l.length} marcate ca rezolvate`); iesiSel() }
  const bulkSterge = async () => { const l = bifateConv(); iesiSel(); await mutaCosConv(l) }
  const stergeDef = async (ids) => {
    if (!(await confirma(ids.length > 1 ? `Ștergi definitiv cele ${ids.length} mesaje? Nu se mai pot recupera.` : 'Ștergi definitiv mesajul? Nu se mai poate recupera.'))) return
    try {
      await stergeDefinitiv({ ids })
      setMesaje(l => l.filter(m => !ids.includes(m.id))); setSel(null); toast('Șters definitiv')
    } catch (e) { toast(e.message, 'error') }
  }
  const golesteCos = async () => {
    if (!(await confirma(`Golești Coșul (${nrCos} mesaje)? Nu se mai pot recupera.`))) return
    try { await stergeDefinitiv({ actiune: 'goleste', casutaId }); setMesaje(l => l.filter(m => !m.sters)); setSel(null); toast('Coșul a fost golit') }
    catch (e) { toast(e.message, 'error') }
  }
  const dupaTrimis = async (idMesaj) => {
    const l = await getMesajeCasuta(casutaId)
    setMesaje(l)
    const m = l.find(x => x.id === idMesaj)
    if (m) setSel(m.conversatieId || m.id)
  }

  if (!incarc && !casute.length) return (
    <>
      <Topbar title="E-mail" subtitle="Mesaje primite și trimise" />
      <div className="content"><div className="card" style={{ padding: 28, textAlign: 'center', color: 'var(--slate)' }}>
        <i className="ti ti-mail-off" style={{ fontSize: 36, color: 'var(--gold)' }} />
        <p style={{ margin: '8px 0 0' }}>{isAdmin ? 'Nicio adresă configurată. Adaug-o din Administrare → Adrese e-mail.' : 'Nu ai drept pe nicio adresă de e-mail.'}</p>
      </div></div>
    </>
  )

  const taburi = [
    ...casute.map(c => ({ key: c.id, label: c.nume || c.adresa, sub: c.adresa, icon: 'ti-mail' })),
    { key: '@clienti', label: 'Clienți', sub: 'cronologie', icon: 'ti-users' },
    { key: '@furnizori', label: 'Furnizori', sub: 'cronologie', icon: 'ti-truck-delivery' },
  ]
  const tabActiv = vedere === 'casuta' ? casutaId : '@' + vedere
  const alegeTab = (k) => { if (k === '@clienti') setVedere('clienti'); else if (k === '@furnizori') setVedere('furnizori'); else { setVedere('casuta'); setCasutaId(k) } }
  const arataLista = !mobil || !conv
  const arataFir = !mobil || !!conv

  return (
    <>
      <Topbar title="E-mail" subtitle={vedere === 'clienti' ? 'Comunicare cu clienții' : vedere === 'furnizori' ? 'Comunicare cu furnizorii' : casuta ? casuta.adresa : 'Mesaje primite și trimise'}>
        {vedere === 'casuta' && isAdmin && <button className="btn btn-ghost" onClick={() => setModalEtichete(true)} title="Etichete"><i className="ti ti-tags" /></button>}
        {vedere === 'casuta' && isAdmin && <button className={`btn ${cos ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setCos(c => !c)} title="Coș"><i className="ti ti-trash" /> Coș{nrCos > 0 && ` (${nrCos})`}</button>}
        {vedere === 'casuta' && <button className="btn btn-ghost" onClick={() => incarca()} title="Reîncarcă"><i className="ti ti-refresh" /></button>}
        {vedere === 'casuta' && <button className="btn btn-primary" onClick={() => setCompune({ catre: '', cc: '', subiect: '', text: '', fisiere: [] })} disabled={!casuta}><i className="ti ti-pencil-plus" /> Mesaj nou</button>}
      </Topbar>
      <div className="content">
        <Taburi taburi={taburi} activ={tabActiv} onSchimba={alegeTab} />
        {vedere !== 'casuta' ? <Conversatii key={vedere} tip={vedere} incorporat idInitial={prmUrl.get('id')} /> : (
        <div style={{ display: 'grid', gridTemplateColumns: mobil ? '1fr' : 'minmax(300px, 380px) 1fr', gap: 14, alignItems: 'start' }}>
          {arataLista && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: 10, borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <input value={cauta} onChange={e => setCauta(e.target.value)} placeholder="Caută în mesaje…" style={{ width: '100%' }} />
                {cos ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--slate)' }}>
                    <span style={{ flex: 1 }}>Coș · mesajele se șterg definitiv după 30 de zile</span>
                    {nrCos > 0 && <button className="btn btn-danger btn-sm" onClick={golesteCos}>Golește</button>}
                  </div>
                ) : modSel ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12 }}>
                    <span style={{ flex: 1, fontWeight: 600 }}>{bifate.size} selectate</span>
                    <button className="btn btn-ghost btn-sm" onClick={() => setBifate(bifate.size === conversatii.length ? new Set() : new Set(conversatii.map(c => c.id)))}>{bifate.size === conversatii.length ? 'Nimic' : 'Toate'}</button>
                    <button className="btn btn-ghost btn-sm" disabled={!bifate.size} onClick={bulkCitit}><i className="ti ti-mail-opened" /> Citit</button>
                    <button className="btn btn-ghost btn-sm" disabled={!bifate.size} onClick={bulkRezolvat}><i className="ti ti-check" /> Rezolvat</button>
                    {isAdmin && <button className="btn btn-danger btn-sm" disabled={!bifate.size} onClick={bulkSterge}><i className="ti ti-trash" /> Șterge</button>}
                    <button className="btn btn-ghost btn-sm" onClick={iesiSel} aria-label="Ieși din selecție"><i className="ti ti-x" /></button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12 }}>
                    <select value={fStare} onChange={e => setFStare(e.target.value)}>
                      <option value="active">Active</option><option value="nou">Noi</option><option value="lucru">În lucru</option><option value="rezolvat">Rezolvate</option><option value="toate">Toate</option>
                    </select>
                    <select value={fAtrib} onChange={e => setFAtrib(e.target.value)}>
                      <option value="toate">Toți</option><option value="mine">Ale mele</option><option value="nea">Neatribuite</option>
                    </select>
                    <select value={fEticheta} onChange={e => setFEticheta(e.target.value)}>
                      <option value="">Orice etichetă</option>{etichetePos.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--slate)', cursor: 'pointer' }}>
                      <input type="checkbox" checked={doarNecitite} onChange={e => setDoarNecitite(e.target.checked)} /> Necitite
                    </label>
                    <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setModSel(true)} title="Selectează mai multe conversații"><i className="ti ti-checkbox" /> Selectează</button>
                  </div>
                )}
              </div>
              <div style={{ maxHeight: mobil ? 'none' : '70vh', overflowY: 'auto' }}>
                {incarc ? <SceletLista />
                  : conversatii.length === 0 ? <p style={{ padding: 20, color: 'var(--slate)', textAlign: 'center', fontSize: 14 }}>{cos ? 'Coșul este gol.' : mesaje.length ? 'Niciun rezultat.' : 'Niciun mesaj încă.'}</p>
                  : conversatii.map(c => {
                    const client = c.alt?.adresa ? clientDupaAdresa.get(c.alt.adresa) : null
                    const activ = sel === c.id
                    return (
                      <RandGlisabil key={c.id} onSterge={isAdmin && !cos && !modSel ? () => mutaCosGlisare(c) : null} onRezolva={!cos && !modSel && c.stare !== 'rezolvat' ? () => rezolva(c) : null}>
                      <button data-cid={c.id} onClick={() => modSel ? comutaBifa(c.id) : deschide(c)}
                        style={{ display: 'block', width: '100%', textAlign: 'left', padding: '11px 14px', border: 'none', borderBottom: '1px solid var(--border)', background: activ ? 'var(--blue-light, #E4E8F2)' : '#fff', cursor: 'pointer', fontFamily: 'inherit' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {modSel && <input type="checkbox" checked={bifate.has(c.id)} readOnly aria-label="Selectează conversația" style={{ flexShrink: 0 }} />}
                          {c.necitite > 0 && <span style={{ width: 8, height: 8, borderRadius: 4, background: '#2B6CB0', flexShrink: 0 }} />}
                          <span style={{ flex: 1, fontSize: 13, fontWeight: c.necitite ? 700 : 600, color: 'var(--blue)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.ultim.directie === 'out' && <i className="ti ti-arrow-back-up" style={{ marginRight: 4, color: 'var(--slate)' }} />}{numeP(c.alt)}
                          </span>
                          <span style={{ fontSize: 11, color: 'var(--slate)' }}>{dataScurta(c.ultim)}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ flex: 1, fontSize: 13, fontWeight: c.necitite ? 700 : 500, color: 'var(--ink, #222)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.subiect}</span>
                          {c.stare !== 'nou' && <span className={`badge ${CULOARE_STARE[c.stare]}`} style={{ fontSize: 10 }}>{STARI[c.stare]}</span>}
                          {c.meta?.atribuit && <span title={`Atribuit: ${c.meta.atribuit.nume}`} style={{ width: 20, height: 20, borderRadius: 10, background: 'var(--blue)', color: '#fff', fontSize: 11, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{initiala(c.meta.atribuit.nume)}</span>}
                        </div>
                        {(c.meta?.etichete || []).length > 0 && <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{c.meta.etichete.map(t => <span key={t} className="badge badge-gray" style={{ fontSize: 10 }}>{t}</span>)}</div>}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--slate)' }}>
                          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{String(c.ultim.text || '').replace(/\s+/g, ' ').slice(0, 90)}</span>
                          {c.areAtas && <i className="ti ti-paperclip" />}
                          {c.msgs.length > 1 && <span>{c.msgs.length}</span>}
                          {c.comentarii.length > 0 && <span title="Comentarii interne"><i className="ti ti-message-2" /> {c.comentarii.length}</span>}
                          {(c.meta?.legat?.nume || client) && <span className="badge badge-blue" style={{ fontSize: 10 }}>{c.meta?.legat?.nume || client}</span>}
                          {c.msgs.some(x => x.facturaPreluata) && <span className="badge badge-green" style={{ fontSize: 10 }}>Factură</span>}
                        </div>
                      </button>
                      </RandGlisabil>
                    )
                  })}
              </div>
              {!mobil && !cos && <div style={{ padding: '6px 12px', borderTop: '1px solid var(--border)', fontSize: 11, color: 'var(--slate)' }}>Taste: j / k = următoarea · e = rezolvat{isAdmin ? ' · # = Coș' : ''}</div>}
            </div>
          )}
          {arataFir && (
            conv ? <Fir conv={conv} mobil={mobil} onInapoi={() => setSel(null)} casuta={casuta} client={conv.alt?.adresa ? clientDupaAdresa.get(conv.alt.adresa) : null} toast={toast} onTrimis={dupaTrimis}
              org={{ meta: conv.meta, comentarii: conv.comentarii, stare: conv.stare, director, myUid: user?.uid, myName: numeMeu, etichete: etichetePos, clienti, furnizori, clientSugerat: conv.alt?.adresa ? { id: clientIdDupaAdresa.get(conv.alt.adresa), nume: clientDupaAdresa.get(conv.alt.adresa) } : null, onSarcina: () => setSarcinaNoua({ titlu: conv.subiect, legat: conv.meta?.legat || null, atribuit: conv.meta?.atribuit || null, legatEmail: { casutaId, convId: conv.id, subiect: conv.subiect } }), onMeta: (p) => salveazaMeta(conv.id, p), onComentariu: (t) => adaugaComentariu(conv.id, t) }}
              cos={cos} isAdmin={isAdmin} onMutaCos={mutaCos} onRestaureaza={restaureaza} onStergeDef={stergeDef} />
              : <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--slate)' }}><i className="ti ti-mail-opened" style={{ fontSize: 36, color: 'var(--gold)' }} /><p style={{ marginTop: 8 }}>Alege o conversație din listă sau scrie un mesaj nou.</p></div>
          )}
        </div>)}
      </div>
      {modalEtichete && <ModalEtichete lista={etichetePos} onClose={() => setModalEtichete(false)} onSalveaza={async (l) => {
        try { await saveEtichetePosibile(l); setEtichetePos(l.length ? l : ETICHETE_IMPLICITE); setModalEtichete(false) } catch (e) { toast(mesajEroare(e, 'Etichetele nu au fost salvate'), 'error') }
      }} />}
      {anulare && (
        <div role="status" style={{ position: 'fixed', left: '50%', bottom: 24, transform: 'translateX(-50%)', zIndex: 1000, background: '#14213D', color: '#fff', padding: '10px 14px', borderRadius: 10, display: 'flex', gap: 14, alignItems: 'center', boxShadow: '0 4px 16px rgba(0,0,0,.25)', fontSize: 14 }}>
          <span>Mutată în Coș</span>
          <button onClick={anuleazaStergere} style={{ background: 'none', border: 'none', color: '#E7C873', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}>Anulează</button>
        </div>
      )}
      {sarcinaNoua && <FormSarcina init={sarcinaNoua} ctx={{ director: director.some(d => d.id === user?.uid) ? director : [...director, { id: user?.uid, nume: numeMeu }], clienti, furnizori, imobile, myUid: user?.uid, myName: numeMeu }}
        onClose={() => setSarcinaNoua(null)} onSalvat={() => { setSarcinaNoua(null); toast('Sarcina a fost creată (vezi Comunicare → Sarcini).') }} />}
      {compune && <Compune st={compune} setSt={setCompune} casuta={casuta} sugestii={sugestii} toast={toast} onTrimis={(id) => { setCompune(null); dupaTrimis(id) }} />}
    </>
  )
}

// ── conversația deschisă + răspuns rapid ───────────────────────────────
function Fir({ conv, mobil, onInapoi, casuta, client, toast, onTrimis, org, cos, isAdmin, onMutaCos, onRestaureaza, onStergeDef }) {
  const [text, setText] = useState('')
  const [fisiere, setFisiere] = useState([])
  const [trimite, setTrimite] = useState(false)
  const [semn, setSemn] = useState(true)
  const sfarsit = useRef(null)
  useEffect(() => { setText(''); setFisiere([]) }, [conv.id])
  useEffect(() => { sfarsit.current?.scrollIntoView?.({ block: 'nearest' }) }, [conv.id, conv.msgs.length])

  const ultimPrimit = [...conv.msgs].reverse().find(m => m.directie === 'in')
  const tinta = ultimPrimit ? ultimPrimit.de?.adresa : conv.ultim.catre?.[0]?.adresa
  const subiect = reSubiect(conv.subiect)

  const adauga = async (e) => {
    const lista = [...e.target.files]; e.target.value = ''
    try {
      const noi = await Promise.all(lista.map(fisierBase64))
      const total = [...fisiere, ...noi]
      if (dimensiune(total) > MAX_ATAS) return toast('Atașamentele depășesc 3 MB în total.', 'error')
      setFisiere(total)
    } catch (er) { toast(er.message, 'error') }
  }
  const raspunde = async () => {
    if (!text.trim()) return toast('Scrie mesajul.', 'error')
    if (!tinta || !EMAIL_RE.test(tinta)) return toast('Nu am adresa destinatarului.', 'error')
    setTrimite(true)
    try {
      const r = await trimiteMesajCasuta({ casutaId: casuta.id, catre: [tinta], subiect, text, raspundeLa: (ultimPrimit || conv.ultim).id, ...cuAtasamente(fisiere), semnatura: semn })
      toast(r.avertisment || 'Mesajul a fost trimis'); setText(''); setFisiere([]); onTrimis(r.id)
    } catch (e) { toast(e.message, 'error') }
    setTrimite(false)
  }

  return (
    <div className="card" style={{ padding: 0 }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
        {mobil && <button className="btn btn-ghost btn-sm" onClick={onInapoi}><i className="ti ti-arrow-left" /></button>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, color: 'var(--blue)', fontSize: 15, wordBreak: 'break-word' }}>{conv.subiect}</div>
          <div style={{ fontSize: 12, color: 'var(--slate)' }}>{numeP(conv.alt)} {conv.alt?.adresa && conv.alt.nume ? `<${conv.alt.adresa}>` : ''}{client && <span className="badge badge-blue" style={{ marginLeft: 6 }}>Client: {client}</span>}</div>
        </div>
        {isAdmin && (cos ? (
          <>
            <button className="btn btn-ghost btn-sm" onClick={() => onRestaureaza(conv.msgs.map(m => m.id))}><i className="ti ti-arrow-back-up" /> Restaurează</button>
            <button className="btn btn-danger btn-sm" onClick={() => onStergeDef(conv.msgs.map(m => m.id))}><i className="ti ti-trash-x" /> Șterge definitiv</button>
          </>
        ) : <button className="btn btn-ghost btn-sm" onClick={() => onMutaCos(conv.msgs.map(m => m.id))} title="Șterge conversația (merge în Coș)"><i className="ti ti-trash" /> Șterge</button>)}
      </div>
      {!cos && <Organizare conv={conv} org={org} />}
      <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, maxHeight: mobil ? 'none' : '55vh', overflowY: 'auto' }}>
        {conv.msgs.map(m => <Mesaj key={m.id} m={m} toast={toast} onSterge={isAdmin && conv.msgs.length > 1 ? () => (cos ? onStergeDef([m.id]) : onMutaCos([m.id])) : null} />)}
        <div ref={sfarsit} />
      </div>
      {!cos && <Comentarii org={org} />}
      {!cos && <div style={{ padding: 14, borderTop: '1px solid var(--border)' }}>
        <div style={{ fontSize: 12, color: 'var(--slate)', marginBottom: 6 }}>Răspunzi către <strong>{tinta || '—'}</strong>, de pe <strong>{casuta.adresa}</strong></div>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={4} placeholder="Scrie răspunsul…" style={{ width: '100%', resize: 'vertical' }} />
        <Fisiere fisiere={fisiere} setFisiere={setFisiere} adauga={adauga} toast={toast} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12, marginTop: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--slate)', cursor: 'pointer' }}><input type="checkbox" checked={semn} onChange={e => setSemn(e.target.checked)} /> Cu semnătură</label>
          <button className="btn btn-primary" onClick={raspunde} disabled={trimite}><i className="ti ti-send" /> {trimite ? 'Se trimite…' : 'Trimite'}</button>
        </div>
      </div>}
    </div>
  )
}

// ── rând de listă cu glisare (doar ecrane tactile) ──
// spre stânga → buton „Șterge” (administrator) · spre dreapta → „Rezolvat” dintr-o mișcare
function RandGlisabil({ onSterge, onRezolva, children }) {
  const [dx, setDx] = useState(0)
  const [deschis, setDeschis] = useState(false)
  const start = useRef(null)
  const glisat = useRef(false)
  if (!onSterge && !onRezolva) return children
  const LATIME = 96
  const min = onSterge ? -LATIME : 0, max = onRezolva ? LATIME : 0
  const poz = deschis ? -LATIME : 0
  const onStart = (e) => { const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY, orizontal: null }; glisat.current = false }
  const onMove = (e) => {
    const st = start.current; if (!st) return
    const t = e.touches[0], ddx = t.clientX - st.x, ddy = t.clientY - st.y
    if (st.orizontal === null && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) st.orizontal = Math.abs(ddx) > Math.abs(ddy)
    if (!st.orizontal) return
    glisat.current = true
    setDx(Math.max(min, Math.min(max, poz + ddx)))
  }
  const onEnd = () => {
    const st = start.current; start.current = null
    if (!st?.orizontal) return
    if (onRezolva && dx > LATIME / 2) { setDx(0); setDeschis(false); onRezolva(); return }
    setDeschis(!!onSterge && dx < -LATIME / 2); setDx(0)
  }
  const pozitie = start.current?.orizontal ? dx : poz
  return (
    <div style={{ position: 'relative', overflow: 'hidden', touchAction: 'pan-y' }}
      onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} onTouchCancel={onEnd}
      onClickCapture={(e) => { if (e.target.closest?.('[data-sterge]')) return; if (glisat.current) { e.stopPropagation(); e.preventDefault(); glisat.current = false } else if (deschis) { e.stopPropagation(); e.preventDefault(); setDeschis(false) } }}>
      {onRezolva && (
        <div aria-hidden="true" style={{ position: 'absolute', top: 0, left: 0, bottom: 0, width: LATIME, background: '#2F855A', color: '#fff', fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <i className="ti ti-check" /> Rezolvat
        </div>
      )}
      {onSterge && (
        <button data-sterge onClick={() => { setDeschis(false); onSterge() }} aria-label="Șterge conversația"
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: LATIME, background: '#C0392B', color: '#fff', border: 'none', fontWeight: 700, fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <i className="ti ti-trash" /> Șterge
        </button>
      )}
      <div style={{ position: 'relative', transform: `translateX(${pozitie}px)`, transition: start.current?.orizontal ? 'none' : 'transform .18s ease', background: '#fff' }}>{children}</div>
    </div>
  )
}

// ── stare, atribuire, etichete, legătură ───────────────────────────────
function Organizare({ conv, org }) {
  const { meta, stare, director, myUid, myName, etichete, clienti, furnizori, clientSugerat, onMeta } = org
  const colegi = director.some(d => d.id === myUid) ? director : [...director, { id: myUid, nume: myName }]
  const et = meta?.etichete || []
  const optiuni = useMemo(() => [...clienti.map(c => ({ eticheta: `Client: ${c.nume}`, tip: 'client', id: c.id, nume: c.nume })), ...furnizori.map(f => ({ eticheta: `Furnizor: ${f.nume}`, tip: 'furnizor', id: f.id, nume: f.nume }))], [clienti, furnizori])
  const [cautaLeg, setCautaLeg] = useState('')
  useEffect(() => setCautaLeg(''), [conv.id])
  const alegeLeg = (v) => { setCautaLeg(v); const o = optiuni.find(x => x.eticheta === v); if (o) { onMeta({ legat: { tip: o.tip, id: o.id, nume: o.nume } }); setCautaLeg('') } }
  const schimbaStare = (v) => onMeta({ stare: v, rezolvatLa: v === 'rezolvat' ? Date.now() : null })
  const atribuie = (uid) => { const d = colegi.find(x => x.id === uid); onMeta({ atribuit: d ? { uid: d.id, nume: d.nume } : null, ...(d && stare === 'nou' ? { stare: 'lucru' } : {}) }) }
  return (
    <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', background: '#FAFBFD', fontSize: 12 }}>
      <label>Stare <select value={stare} onChange={e => schimbaStare(e.target.value)}>{Object.entries(STARI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Atribuit <select value={meta?.atribuit?.uid || ''} onChange={e => atribuie(e.target.value)}>
        <option value="">— nimeni —</option>{colegi.map(d => <option key={d.id} value={d.id}>{d.nume}{d.id === myUid ? ' (eu)' : ''}</option>)}</select></label>
      {meta?.atribuit?.uid !== myUid && <button className="btn btn-ghost btn-sm" onClick={() => atribuie(myUid)}>Preiau eu</button>}
      <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
        {etichete.map(t => (
          <button key={t} onClick={() => onMeta({ etichete: et.includes(t) ? et.filter(x => x !== t) : [...et, t] })}
            className={`badge ${et.includes(t) ? 'badge-blue' : 'badge-gray'}`} style={{ cursor: 'pointer', border: 'none', opacity: et.includes(t) ? 1 : .6 }}>{t}</button>
        ))}
      </span>
      <button className="btn btn-ghost btn-sm" onClick={org.onSarcina}><i className="ti ti-checklist" /> Sarcină</button>
      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
        {meta?.legat ? (
          <span className="badge badge-blue">{meta.legat.tip === 'furnizor' ? 'Furnizor' : 'Client'}: {meta.legat.nume} <button onClick={() => onMeta({ legat: null })} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0 }} aria-label="Elimină legătura"><i className="ti ti-x" /></button></span>
        ) : (
          <>
            {clientSugerat?.id && <button className="btn btn-ghost btn-sm" onClick={() => onMeta({ legat: { tip: 'client', id: clientSugerat.id, nume: clientSugerat.nume } })}><i className="ti ti-link" /> Leagă de {clientSugerat.nume}</button>}
            <input list="legaturi-email" value={cautaLeg} onChange={e => alegeLeg(e.target.value)} placeholder="Leagă de client / furnizor…" style={{ width: 190 }} />
            <datalist id="legaturi-email">{optiuni.map(o => <option key={o.eticheta} value={o.eticheta} />)}</datalist>
          </>
        )}
      </span>
    </div>
  )
}

// ── comentarii interne (vizibile doar echipei) ─────────────────────────
function Comentarii({ org }) {
  const [t, setT] = useState('')
  const [trimite, setTrimite] = useState(false)
  const lista = org.comentarii
  const adauga = async () => { if (!t.trim()) return; setTrimite(true); await org.onComentariu(t.trim()); setT(''); setTrimite(false) }
  const colegi = org.director.filter(d => d.id !== org.myUid)
  return (
    <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border)', background: '#FFFBEF' }}>
      <div style={{ fontSize: 12, color: 'var(--amber, #8a6d00)', fontWeight: 600, marginBottom: 6 }}><i className="ti ti-lock" /> Comentarii interne — nu se trimit pe e-mail</div>
      {lista.map(c => (
        <div key={c.id} style={{ fontSize: 13, marginBottom: 6 }}>
          <strong>{c.autorNume}</strong> <span style={{ color: 'var(--slate)', fontSize: 11 }}>{new Date(sec(c.creatLa) * 1000 || Date.now()).toLocaleString('ro-RO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
          <div style={{ whiteSpace: 'pre-wrap' }}>{c.text}</div>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8 }}>
        <textarea value={t} onChange={e => setT(e.target.value)} rows={2} placeholder="Scrie un comentariu pentru colegi… (@Nume notifică un coleg)" style={{ flex: 1, resize: 'vertical' }} />
        <select value="" onChange={e => { if (e.target.value) setT(x => `${x}${x && !x.endsWith(' ') ? ' ' : ''}@${e.target.value} `) }} style={{ width: 100, alignSelf: 'flex-end' }}>
          <option value="">@ coleg</option>{colegi.map(d => <option key={d.id} value={d.nume}>{d.nume}</option>)}</select>
        <button className="btn btn-ghost" style={{ alignSelf: 'flex-end' }} onClick={adauga} disabled={trimite}><i className="ti ti-send" /></button>
      </div>
    </div>
  )
}

function ModalEtichete({ lista, onSalveaza, onClose }) {
  const [t, setT] = useState(lista.join('\n'))
  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-box">
        <div className="modal-head"><h3>Etichete e-mail</h3><button className="modal-close" onClick={onClose}><i className="ti ti-x" /></button></div>
        <div className="modal-body"><label style={{ fontSize: 13 }}>O etichetă pe rând</label>
          <textarea value={t} onChange={e => setT(e.target.value)} rows={10} style={{ width: '100%' }} /></div>
        <div className="modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: 12 }}>
          <button className="btn btn-ghost" onClick={onClose}>Renunță</button>
          <button className="btn btn-primary" onClick={() => onSalveaza([...new Set(t.split('\n').map(x => x.trim()).filter(Boolean))])}>Salvează</button>
        </div>
      </div>
    </div>
  )
}

function Fisiere({ fisiere, setFisiere, adauga, toast }) {
  const [arhiva, setArhiva] = useState(false)
  const dinArhiva = (docs) => {
    const noi = docs.filter(d => !fisiere.some(f => f.docId === d.id)).map(d => ({ docId: d.id, nume: d.nume || 'document', marime: d.marime || 0 }))
    const total = [...fisiere, ...noi]
    if (dimensiune(total) > MAX_ATAS) return toast('Atașamentele depășesc 3 MB în total.', 'error')
    setFisiere(total); setArhiva(false)
  }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 8 }}>
      <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}><i className="ti ti-paperclip" /> Atașează
        <input type="file" multiple onChange={adauga} style={{ display: 'none' }} /></label>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setArhiva(true)}><i className="ti ti-archive" /> Din arhivă</button>
      {arhiva && <PickerArhiva onClose={() => setArhiva(false)} onAdauga={dinArhiva} toast={toast} />}
      {fisiere.map((f, i) => (
        <span key={i} className="badge badge-gray" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{f.docId && <i className="ti ti-archive" />}{f.nume}
          <button onClick={() => setFisiere(fisiere.filter((_, j) => j !== i))} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0 }} aria-label="Elimină"><i className="ti ti-x" /></button></span>
      ))}
    </div>
  )
}

function Mesaj({ m, toast, onSterge }) {
  const [tot, setTot] = useState(false)
  const [arhiveaza, setArhiveaza] = useState(null) // indexul atașamentului care se salvează
  const [salvate, setSalvate] = useState({})
  const iesire = m.directie === 'out'
  const text = String(m.text || '')
  const lung = text.length > 1500 && !tot
  const descarca = async (i) => {
    try { window.open(await urlAtasament(m.id, i), '_blank', 'noopener') } catch (e) { toast(e.message, 'error') }
  }
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, background: iesire ? 'var(--blue-light, #EEF1F8)' : '#fff', marginLeft: iesire ? 24 : 0, marginRight: iesire ? 0 : 24 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 6 }}>
        <strong style={{ fontSize: 13, color: 'var(--blue)' }}>{iesire ? `${numeP(m.de)}${m.trimisDe ? ` · ${m.trimisDe}` : ''}` : numeP(m.de)}</strong>
        {!iesire && m.de?.nume && <span style={{ fontSize: 12, color: 'var(--slate)' }}>{m.de.adresa}</span>}
        {m.facturaPreluata && <span className="badge badge-green" style={{ fontSize: 11 }}><i className="ti ti-receipt" /> Factură preluată</span>}
        <span style={{ fontSize: 12, color: 'var(--slate)', marginLeft: 'auto' }}>{dataLunga(m)}</span>
        {onSterge && <button className="btn btn-ghost btn-sm" onClick={onSterge} title="Șterge acest mesaj" style={{ padding: '0 6px' }}><i className="ti ti-trash" /></button>}
      </div>
      <div style={{ fontSize: 12, color: 'var(--slate)', marginBottom: 8 }}>Către: {(m.catre || []).map(numeP).join(', ') || '—'}{(m.cc || []).length > 0 && ` · Cc: ${m.cc.map(numeP).join(', ')}`}</div>
      <div style={{ fontSize: 14, whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.5 }}>{lung ? text.slice(0, 1500) + '…' : text || '(fără text)'}</div>
      {text.length > 1500 && <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => setTot(t => !t)}>{tot ? 'Restrânge' : 'Arată tot'}</button>}
      {(m.atasamente || []).length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          {m.atasamente.map((a, i) => (
            <span key={i} style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', maxWidth: '100%' }}>
              <button className="btn btn-ghost btn-sm" style={{ maxWidth: '100%', textAlign: 'left', height: 'auto', whiteSpace: 'normal', wordBreak: 'break-word' }} onClick={() => descarca(i)}><i className="ti ti-paperclip" /> {a.nume} <small style={{ color: 'var(--slate)' }}>{marime(a.marime || 0)}</small></button>
              {/* Mail de pe iPhone trimite și PDF-urile „inline”: ascundem butonul doar pentru imaginile mici din semnături */}
              {!(a.inline && /^image\//.test(a.tip || '') && (a.marime || 0) < 20000) && (salvate[i]
                ? <span className="badge badge-green" style={{ alignSelf: 'center' }}><i className="ti ti-check" /> Salvat</span>
                : <button className="btn btn-ghost btn-sm" onClick={() => setArhiveaza(i)} title="Salvează în Arhiva de documente"><i className="ti ti-archive" /> În arhivă</button>)}
            </span>
          ))}
        </div>
      )}
      {arhiveaza !== null && <SalveazaArhiva m={m} index={arhiveaza} toast={toast} onClose={() => setArhiveaza(null)} onSalvat={() => { setSalvate(s => ({ ...s, [arhiveaza]: true })); setArhiveaza(null) }} />}
    </div>
  )
}

// ── mesaj nou ──────────────────────────────────────────────────────────
function Compune({ st, setSt, casuta, sugestii, toast, onTrimis }) {
  const [trimite, setTrimite] = useState(false)
  const [semn, setSemn] = useState(true)
  const set = (k, v) => setSt(s => ({ ...s, [k]: v }))
  const adauga = async (e) => {
    const lista = [...e.target.files]; e.target.value = ''
    try {
      const noi = await Promise.all(lista.map(fisierBase64))
      const total = [...st.fisiere, ...noi]
      if (dimensiune(total) > MAX_ATAS) return toast('Atașamentele depășesc 3 MB în total.', 'error')
      set('fisiere', total)
    } catch (er) { toast(er.message, 'error') }
  }
  const trimiteMesaj = async () => {
    const catre = listaAdrese(st.catre), cc = listaAdrese(st.cc)
    if (!catre.length || [...catre, ...cc].some(a => !EMAIL_RE.test(a))) return toast('Verifică adresele destinatarilor.', 'error')
    if (!st.subiect.trim()) return toast('Adaugă un subiect.', 'error')
    if (!st.text.trim()) return toast('Scrie mesajul.', 'error')
    setTrimite(true)
    try {
      const r = await trimiteMesajCasuta({ casutaId: casuta.id, catre, cc, subiect: st.subiect.trim(), text: st.text, ...cuAtasamente(st.fisiere), semnatura: semn })
      toast(r.avertisment || 'Mesajul a fost trimis'); onTrimis(r.id)
    } catch (e) { toast(e.message, 'error') }
    setTrimite(false)
  }
  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setSt(null)}>
      <div className="modal-box">
        <div className="modal-head"><h3>Mesaj nou · de la {casuta.adresa}</h3><button className="modal-close" onClick={() => setSt(null)}><i className="ti ti-x" /></button></div>
        <div className="modal-body">
          <div className="form-grid">
            <div className="form-group full"><label>Către * (mai multe adrese, separate prin virgulă)</label>
              <input list="sugestii-clienti" value={st.catre} onChange={e => set('catre', e.target.value)} placeholder="client@exemplu.ro" />
              <datalist id="sugestii-clienti">{sugestii.map(s => <option key={s.a} value={s.a}>{s.n}</option>)}</datalist></div>
            <div className="form-group full"><label>Cc</label><input value={st.cc} onChange={e => set('cc', e.target.value)} /></div>
            <div className="form-group full"><label>Subiect *</label><input value={st.subiect} onChange={e => set('subiect', e.target.value)} /></div>
            <div className="form-group full"><label>Mesaj *</label><textarea rows={8} value={st.text} onChange={e => set('text', e.target.value)} style={{ resize: 'vertical' }} />
              <Fisiere fisiere={st.fisiere} setFisiere={(f) => set('fisiere', f)} adauga={adauga} toast={toast} /></div>
          </div>
        </div>
        <div className="modal-footer">
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--slate)', cursor: 'pointer', marginRight: 'auto' }}><input type="checkbox" checked={semn} onChange={e => setSemn(e.target.checked)} /> Cu semnătură</label>
          <button className="btn btn-ghost" onClick={() => setSt(null)}>Anulează</button>
          <button className="btn btn-primary" onClick={trimiteMesaj} disabled={trimite}><i className="ti ti-send" /> {trimite ? 'Se trimite…' : 'Trimite'}</button>
        </div>
      </div>
    </div>
  )
}

// ── alege documente din Arhivă ca atașamente ───────────────────────────
const ETICHETE = { client: 'Client', imobil: 'Imobil', entitate: 'Firmă', furnizor: 'Furnizor', manager: 'Manager' }
const ORDINE = ['client', 'imobil', 'entitate', 'furnizor', 'manager']
function PickerArhiva({ onClose, onAdauga, toast }) {
  const { isAdmin } = useAuth()
  const [docs, setDocs] = useState([])
  const [incarc, setIncarc] = useState(true)
  const [cauta, setCauta] = useState('')
  const [cat, setCat] = useState(null)       // categoria deschisă
  const [ent, setEnt] = useState(null)       // entitatea deschisă ({ id, nume })
  const [alese, setAlese] = useState([])
  useEffect(() => {
    (async () => {
      try {
        // Aceleași documente ca în Arhivă, în limita accesului fiecăruia (imobile · firme cu acces · furnizori)
        const m = new Map()
        const adauga = (l) => l.forEach(d => m.set(d.id, d))
        adauga(await getDocumente())
        if (!isAdmin) {
          const firme = await getEntitatiEmitente().catch(() => [])
          const rez = await Promise.all([...firme.map(e => getDocumenteEntitate(e.id).catch(() => [])), getDocumenteFurnizoriToate().catch(() => [])])
          rez.forEach(adauga)
        }
        const l = [...m.values()].filter(d => d.url).sort((a, b) => String(a.nume).localeCompare(String(b.nume)))
        setDocs(l)
        const tipuri = ORDINE.filter(t => l.some(d => d.entityType === t))
        if (tipuri.length === 1) setCat(tipuri[0])
      } catch (e) { toast(mesajEroare(e, 'Încărcare arhivă'), 'error') }
      setIncarc(false)
    })()
  }, [])
  const q = cauta.trim().toLowerCase()
  const categorii = ORDINE.filter(t => docs.some(d => d.entityType === t))
  const entitati = useMemo(() => {
    const g = new Map()
    docs.filter(d => d.entityType === cat).forEach(d => { const e = g.get(d.entityId) || g.set(d.entityId, { id: d.entityId, nume: d.entityNume || '—', n: 0 }).get(d.entityId); e.n++ })
    return [...g.values()].sort((a, b) => String(a.nume).localeCompare(String(b.nume)))
  }, [docs, cat])
  const comuta = (d) => setAlese(a => a.some(x => x.id === d.id) ? a.filter(x => x.id !== d.id) : [...a, d])
  const esteAles = (d) => alese.some(x => x.id === d.id)
  const total = alese.reduce((t, d) => t + (d.marime || 0), 0)

  const rand = (d, arataEntitate = false) => (
    <label key={d.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid var(--border)', cursor: 'pointer', background: esteAles(d) ? 'var(--blue-light, #E4E8F2)' : '#fff' }}>
      <input type="checkbox" checked={esteAles(d)} onChange={() => comuta(d)} style={{ width: 17, height: 17 }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--blue)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.nume}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--slate)' }}>
          {arataEntitate && `${ETICHETE[d.entityType] || d.entityType}: ${d.entityNume || '—'} · `}{d.tip && d.tip !== d.nume ? d.tip : 'Document'}{d.an ? ` · ${d.an}` : ''}{d.marime ? ` · ${marime(d.marime)}` : ''}
        </span>
      </span>
    </label>
  )
  const lista = (children) => <div style={{ maxHeight: '44vh', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>{children}</div>

  let corp
  if (incarc) corp = <SceletLista randuri={4} />
  else if (!docs.length) corp = <p style={{ color: 'var(--slate)' }}>Nu ai documente în Arhivă la care ai acces.</p>
  else if (q) { // căutare rapidă în toate documentele la care ai acces
    const l = docs.filter(d => [d.nume, d.entityNume, d.tip, d.an].join(' ').toLowerCase().includes(q))
    corp = lista(l.length ? l.map(d => rand(d, true)) : <p style={{ padding: 14, color: 'var(--slate)' }}>Niciun document.</p>)
  } else if (!cat) {
    corp = (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
        {categorii.map(t => (
          <button key={t} className="btn btn-ghost" onClick={() => setCat(t)} style={{ justifyContent: 'space-between' }}>
            <span>{ETICHETE[t] || t}</span><small style={{ color: 'var(--slate)' }}>{docs.filter(d => d.entityType === t).length}</small>
          </button>
        ))}
      </div>
    )
  } else if (!ent) {
    corp = (
      <>
        {categorii.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => setCat(null)} style={{ marginBottom: 8 }}><i className="ti ti-arrow-left" /> {ETICHETE[cat]}</button>}
        {lista(entitati.map(e => (
          <button key={e.id} onClick={() => setEnt(e)} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', border: 'none', borderBottom: '1px solid var(--border)', background: '#fff', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 }}>
            <span style={{ color: 'var(--blue)', fontWeight: 600 }}>{e.nume}</span>
            <span style={{ color: 'var(--slate)', fontSize: 12 }}>{e.n} {e.n === 1 ? 'document' : 'documente'} <i className="ti ti-chevron-right" /></span>
          </button>
        )))}
      </>
    )
  } else {
    const l = docs.filter(d => d.entityType === cat && d.entityId === ent.id)
    const grupe = new Map()
    l.forEach(d => { const k = d.tip && d.tip !== d.nume ? d.tip : 'Alte documente'; (grupe.get(k) || grupe.set(k, []).get(k)).push(d) })
    corp = (
      <>
        <button className="btn btn-ghost btn-sm" onClick={() => setEnt(null)} style={{ marginBottom: 8 }}><i className="ti ti-arrow-left" /> {ETICHETE[cat]} · <b>{ent.nume}</b></button>
        {lista([...grupe.entries()].map(([tip, ld]) => (
          <div key={tip}>
            <div style={{ padding: '6px 12px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: .4, color: 'var(--slate)', background: 'var(--bg, #F5F3EE)' }}>{tip}</div>
            {ld.sort((a, b) => Number(b.an || 0) - Number(a.an || 0)).map(d => rand(d))}
          </div>
        )))}
      </>
    )
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-box">
        <div className="modal-head"><h3>Atașează din Arhivă</h3><button className="modal-close" onClick={onClose}><i className="ti ti-x" /></button></div>
        <div className="modal-body">
          <input value={cauta} onChange={e => setCauta(e.target.value)} placeholder="Caută rapid după document, client, imobil, an…" style={{ width: '100%', marginBottom: 10 }} />
          {corp}
          <div style={{ fontSize: 12, color: 'var(--slate)', marginTop: 8 }}>
            {alese.length ? <>Alese: <b>{alese.length}</b>{total ? ` · ${marime(total)}` : ''} · </> : ''}Maximum 3 MB în total pe mesaj. Vezi doar documentele la care ai acces.
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>Anulează</button>
          <button className="btn btn-primary" disabled={!alese.length} onClick={() => onAdauga(alese)}><i className="ti ti-paperclip" /> Atașează{alese.length ? ` (${alese.length})` : ''}</button>
        </div>
      </div>
    </div>
  )
}

// ── salvează un atașament primit în Arhivă ─────────────────────────────
const TIPURI_DOC = {
  client_PF: ['Carte de identitate', 'Contract de închiriere', 'Act adițional', 'Procură', 'Dovadă venit', 'Altul'],
  client_PJ: ['Contract de închiriere', 'Act adițional', 'Certificat înregistrare ORC', 'CUI / CIF', 'Statut firmă', 'Hotărâre AGA', 'Împuternicire', 'Altul'],
  imobil: ['Act de proprietate', 'Contract vânzare-cumpărare', 'Extras carte funciară', 'Extras de informare', 'Autorizație construcție', 'Certificat energetic', 'Releveu / Plan cadastral', 'Asigurare imobil', 'Altul'],
  entitate: ['Act constitutiv', 'Certificat înregistrare', 'Document fiscal', 'Contract', 'Altul'],
  furnizor: ['Contract furnizare', 'Act adițional', 'Ofertă', 'Corespondență', 'Altul'],
}
function SalveazaArhiva({ m, index, toast, onClose, onSalvat }) {
  const { user, isAdmin } = useAuth()
  const { imobile } = useImobile()
  const a = m.atasamente[index]
  const [clienti, setClienti] = useState([])
  const [firme, setFirme] = useState([])
  const [furnizori, setFurnizori] = useState([])
  const [cat, setCat] = useState('client')
  const [ent, setEnt] = useState('')
  const [tip, setTip] = useState('')
  const [tipCustom, setTipCustom] = useState('')
  const [an, setAn] = useState(new Date().getFullYear())
  const [nume, setNume] = useState(String(a.nume || '').replace(/\.[^.]+$/, ''))
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    getClienti().then(setClienti).catch(() => {})
    getEntitatiEmitente().then(setFirme).catch(() => {})
    if (isAdmin) getFurnizori().then(setFurnizori).catch(() => {})
  }, [])
  useEffect(() => { setEnt(''); setTip('') }, [cat])
  const optiuni = cat === 'client' ? clienti.filter(c => c.activ !== false).map(c => ({ id: c.id, nume: c.nume, pj: c.tip === 'PJ' }))
    : cat === 'imobil' ? imobile.map(i => ({ id: i.id, nume: i.nume }))
    : cat === 'entitate' ? firme.map(f => ({ id: f.id, nume: f.nume }))
    : furnizori.map(f => ({ id: f.id, nume: f.nume || f.denumire }))
  const sel = optiuni.find(o => o.id === ent)
  const cheieTip = cat === 'client' ? (sel?.pj ? 'client_PJ' : 'client_PF') : cat
  const salveaza = async () => {
    if (!sel) return toast('Alege entitatea.', 'error')
    if (!nume.trim()) return toast('Completează numele documentului.', 'error')
    const tipDoc = tip === 'Altul' ? tipCustom : tip
    // „Act de proprietate” pe un imobil devine și linkul „Act proprietate” din Imobile și spații
    const esteAct = cat === 'imobil' && tipDoc === 'Act de proprietate'
    let seteazaAct = esteAct
    if (esteAct && imobile.find(i => i.id === ent)?.actUrl) {
      seteazaAct = await confirma('Imobilul are deja un act de proprietate legat în Imobile și spații. Îl înlocuiești cu acest document? (Documentul se salvează oricum în Arhivă.)', { eticheta: 'Înlocuiește', pericol: false })
    }
    setSaving(true)
    try {
      const f = await copiazaInArhiva({ mesajId: m.id, index, categorie: cat, entitateId: ent })
      const data = { entityType: cat, entityId: ent, entityNume: sel.nume, nume: nume.trim(), tip: tipDoc || nume.trim(), an: Number(an), url: f.url, path: f.path, format: f.format, marime: f.marime, uploadatDe: user?.uid, sursaMesajId: m.id }
      if (cat === 'entitate') await addDocumentEntitate(data)
      else if (cat === 'furnizor') await addDocumentFurnizor(data)
      else await addDocument(cat === 'imobil' ? { ...data, imobilId: ent } : data)
      let notaAct = ''
      if (seteazaAct) {
        try { await updateImobil(ent, { actUrl: f.url }); notaAct = ' · setat ca act de proprietate al imobilului' }
        catch { notaAct = ' · actul nu a putut fi legat de imobil (nu ai drept de editare pe imobil)' }
      }
      toast('Salvat în Arhivă' + notaAct); onSalvat()
    } catch (e) { toast(e.message || mesajEroare(e, 'Salvare în arhivă'), 'error') }
    setSaving(false)
  }
  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-box">
        <div className="modal-head"><h3>Salvează în Arhivă</h3><button className="modal-close" onClick={onClose}><i className="ti ti-x" /></button></div>
        <div className="modal-body">
          <div style={{ fontSize: 13, color: 'var(--slate)', marginBottom: 10 }}><i className="ti ti-paperclip" /> {a.nume}</div>
          <div className="form-grid">
            <div className="form-group"><label>Aparține de</label>
              <select value={cat} onChange={e => setCat(e.target.value)}>
                <option value="client">Client</option><option value="imobil">Imobil</option><option value="entitate">Firmă emitentă</option>{isAdmin && <option value="furnizor">Furnizor</option>}
              </select></div>
            <div className="form-group"><label>{ETICHETE[cat]} *</label>
              <select value={ent} onChange={e => setEnt(e.target.value)}><option value="">— alege —</option>{optiuni.map(o => <option key={o.id} value={o.id}>{o.nume}</option>)}</select></div>
            <div className="form-group full"><label>Nume document *</label><input value={nume} onChange={e => setNume(e.target.value)} /></div>
            <div className="form-group"><label>Tip</label>
              <select value={tip} onChange={e => setTip(e.target.value)}><option value="">— alege —</option>{(TIPURI_DOC[cheieTip] || []).map(t => <option key={t} value={t}>{t}</option>)}</select></div>
            <div className="form-group"><label>An</label>
              <select value={an} onChange={e => setAn(e.target.value)}>{Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - i).map(y => <option key={y} value={y}>{y}</option>)}</select></div>
            {tip === 'Altul' && <div className="form-group full"><label>Tip personalizat</label><input value={tipCustom} onChange={e => setTipCustom(e.target.value)} /></div>}
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>Anulează</button>
          <button className="btn btn-primary" onClick={salveaza} disabled={saving}><i className="ti ti-archive" /> {saving ? 'Se salvează…' : 'Salvează'}</button>
        </div>
      </div>
    </div>
  )
}
