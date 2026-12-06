import { useEffect, useMemo, useRef, useState } from 'react'
import Taburi from '../../../shared/components/Taburi'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { getCasute, getMesajeCasuta, marcheazaMesajCitit, getClienti, mutaInCos, restaureazaDinCos } from '../../../shared/firebase/firestore'
import { trimiteMesajCasuta, urlAtasament, fisierBase64, stergeDefinitiv } from '../../../shared/services/casuteService'
import { mesajEroare } from '../../../shared/utils/eroare'

const MAX_ATAS = 3_000_000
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

  const casuta = casute.find(c => c.id === casutaId) || null

  useEffect(() => {
    (async () => {
      try {
        const c = (await getCasute()).filter(x => x.activ !== false)
        setCasute(c)
        const salvat = (() => { try { return localStorage.getItem('comunicare_casuta') } catch { return null } })()
        setCasutaId(c.find(x => x.id === salvat)?.id || c[0]?.id || null)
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
  const sugestii = useMemo(() => [...clientDupaAdresa.entries()].map(([a, n]) => ({ a, n })), [clientDupaAdresa])

  const conversatii = useMemo(() => {
    const g = new Map()
    mesaje.filter(m => cos ? m.sters : !m.sters).forEach(m => { const k = m.conversatieId || m.id; (g.get(k) || g.set(k, []).get(k)).push(m) })
    const q = cauta.trim().toLowerCase()
    return [...g.entries()].map(([id, msgs]) => {
      const ultim = msgs[msgs.length - 1]
      const necitite = msgs.filter(x => x.directie === 'in' && !x.citit).length
      const alt = ultim.directie === 'in' ? ultim.de : ultim.catre?.[0]
      return { id, msgs, ultim, necitite, subiect: msgs[0].subiect || '(fără subiect)', alt, areAtas: msgs.some(x => (x.atasamente || []).length) }
    }).filter(c => (!doarNecitite || c.necitite > 0) && (!q || [c.subiect, c.alt?.adresa, c.alt?.nume, ...c.msgs.map(x => x.text)].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => ms(b.ultim) - ms(a.ultim))
  }, [mesaje, cauta, doarNecitite, cos])
  const conv = sel ? conversatii.find(c => c.id === sel) || null : null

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
  const restaureaza = (ids) => actiuneCos(ids, restaureazaDinCos, 'rest')
  const stergeDef = async (ids) => {
    if (!confirm(ids.length > 1 ? `Ștergi definitiv cele ${ids.length} mesaje? Nu se mai pot recupera.` : 'Ștergi definitiv mesajul? Nu se mai poate recupera.')) return
    try {
      await stergeDefinitiv({ ids })
      setMesaje(l => l.filter(m => !ids.includes(m.id))); setSel(null); toast('Șters definitiv')
    } catch (e) { toast(e.message, 'error') }
  }
  const golesteCos = async () => {
    if (!confirm(`Golești Coșul (${nrCos} mesaje)? Nu se mai pot recupera.`)) return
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
      <Topbar title="Comunicare" subtitle="Mesaje primite și trimise" />
      <div className="content"><div className="card" style={{ padding: 28, textAlign: 'center', color: 'var(--slate)' }}>
        <i className="ti ti-mail-off" style={{ fontSize: 36, color: 'var(--gold)' }} />
        <p style={{ margin: '8px 0 0' }}>{isAdmin ? 'Nicio adresă configurată. Adaug-o din Administrare → Adrese e-mail.' : 'Nu ai drept pe nicio adresă de e-mail.'}</p>
      </div></div>
    </>
  )

  const taburi = casute.map(c => ({ key: c.id, label: c.nume || c.adresa, sub: c.adresa, icon: 'ti-mail' }))
  const arataLista = !mobil || !conv
  const arataFir = !mobil || !!conv

  return (
    <>
      <Topbar title="Comunicare" subtitle={casuta ? casuta.adresa : 'Mesaje primite și trimise'}>
        {isAdmin && <button className={`btn ${cos ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setCos(c => !c)} title="Coș"><i className="ti ti-trash" /> Coș{nrCos > 0 && ` (${nrCos})`}</button>}
        <button className="btn btn-ghost" onClick={() => incarca()} title="Reîncarcă"><i className="ti ti-refresh" /></button>
        <button className="btn btn-primary" onClick={() => setCompune({ catre: '', cc: '', subiect: '', text: '', fisiere: [] })} disabled={!casuta}><i className="ti ti-pencil-plus" /> Mesaj nou</button>
      </Topbar>
      <div className="content">
        {casute.length > 1 && <Taburi taburi={taburi} activ={casutaId} onSchimba={setCasutaId} />}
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
                ) : (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--slate)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={doarNecitite} onChange={e => setDoarNecitite(e.target.checked)} /> Doar necitite
                  </label>
                )}
              </div>
              <div style={{ maxHeight: mobil ? 'none' : '70vh', overflowY: 'auto' }}>
                {incarc ? <p style={{ padding: 16, color: 'var(--slate)' }}>Se încarcă…</p>
                  : conversatii.length === 0 ? <p style={{ padding: 20, color: 'var(--slate)', textAlign: 'center', fontSize: 14 }}>{cos ? 'Coșul este gol.' : mesaje.length ? 'Niciun rezultat.' : 'Niciun mesaj încă.'}</p>
                  : conversatii.map(c => {
                    const client = c.alt?.adresa ? clientDupaAdresa.get(c.alt.adresa) : null
                    const activ = sel === c.id
                    return (
                      <button key={c.id} onClick={() => deschide(c)}
                        style={{ display: 'block', width: '100%', textAlign: 'left', padding: '11px 14px', border: 'none', borderBottom: '1px solid var(--border)', background: activ ? 'var(--blue-light, #E4E8F2)' : '#fff', cursor: 'pointer', fontFamily: 'inherit' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {c.necitite > 0 && <span style={{ width: 8, height: 8, borderRadius: 4, background: '#2B6CB0', flexShrink: 0 }} />}
                          <span style={{ flex: 1, fontSize: 13, fontWeight: c.necitite ? 700 : 600, color: 'var(--blue)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.ultim.directie === 'out' && <i className="ti ti-arrow-back-up" style={{ marginRight: 4, color: 'var(--slate)' }} />}{numeP(c.alt)}
                          </span>
                          <span style={{ fontSize: 11, color: 'var(--slate)' }}>{dataScurta(c.ultim)}</span>
                        </div>
                        <div style={{ fontSize: 13, fontWeight: c.necitite ? 700 : 500, color: 'var(--ink, #222)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.subiect}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--slate)' }}>
                          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{String(c.ultim.text || '').replace(/\s+/g, ' ').slice(0, 90)}</span>
                          {c.areAtas && <i className="ti ti-paperclip" />}
                          {c.msgs.length > 1 && <span>{c.msgs.length}</span>}
                          {client && <span className="badge badge-blue" style={{ fontSize: 10 }}>{client}</span>}
                        </div>
                      </button>
                    )
                  })}
              </div>
            </div>
          )}
          {arataFir && (
            conv ? <Fir conv={conv} mobil={mobil} onInapoi={() => setSel(null)} casuta={casuta} client={conv.alt?.adresa ? clientDupaAdresa.get(conv.alt.adresa) : null} toast={toast} onTrimis={dupaTrimis}
              cos={cos} isAdmin={isAdmin} onMutaCos={mutaCos} onRestaureaza={restaureaza} onStergeDef={stergeDef} />
              : <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--slate)' }}><i className="ti ti-mail-opened" style={{ fontSize: 36, color: 'var(--gold)' }} /><p style={{ marginTop: 8 }}>Alege o conversație din listă sau scrie un mesaj nou.</p></div>
          )}
        </div>
      </div>
      {compune && <Compune st={compune} setSt={setCompune} casuta={casuta} sugestii={sugestii} toast={toast} onTrimis={(id) => { setCompune(null); dupaTrimis(id) }} />}
    </>
  )
}

// ── conversația deschisă + răspuns rapid ───────────────────────────────
function Fir({ conv, mobil, onInapoi, casuta, client, toast, onTrimis, cos, isAdmin, onMutaCos, onRestaureaza, onStergeDef }) {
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
      if (total.reduce((t, f) => t + f.base64.length, 0) * 0.75 > MAX_ATAS) return toast('Atașamentele depășesc 3 MB în total.', 'error')
      setFisiere(total)
    } catch (er) { toast(er.message, 'error') }
  }
  const raspunde = async () => {
    if (!text.trim()) return toast('Scrie mesajul.', 'error')
    if (!tinta || !EMAIL_RE.test(tinta)) return toast('Nu am adresa destinatarului.', 'error')
    setTrimite(true)
    try {
      const r = await trimiteMesajCasuta({ casutaId: casuta.id, catre: [tinta], subiect, text, raspundeLa: (ultimPrimit || conv.ultim).id, atasamente: fisiere, semnatura: semn })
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
      <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, maxHeight: mobil ? 'none' : '55vh', overflowY: 'auto' }}>
        {conv.msgs.map(m => <Mesaj key={m.id} m={m} toast={toast} onSterge={isAdmin && conv.msgs.length > 1 ? () => (cos ? onStergeDef([m.id]) : onMutaCos([m.id])) : null} />)}
        <div ref={sfarsit} />
      </div>
      {!cos && <div style={{ padding: 14, borderTop: '1px solid var(--border)' }}>
        <div style={{ fontSize: 12, color: 'var(--slate)', marginBottom: 6 }}>Răspunzi către <strong>{tinta || '—'}</strong>, de pe <strong>{casuta.adresa}</strong></div>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={4} placeholder="Scrie răspunsul…" style={{ width: '100%', resize: 'vertical' }} />
        <Fisiere fisiere={fisiere} setFisiere={setFisiere} adauga={adauga} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12, marginTop: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--slate)', cursor: 'pointer' }}><input type="checkbox" checked={semn} onChange={e => setSemn(e.target.checked)} /> Cu semnătură</label>
          <button className="btn btn-primary" onClick={raspunde} disabled={trimite}><i className="ti ti-send" /> {trimite ? 'Se trimite…' : 'Trimite'}</button>
        </div>
      </div>}
    </div>
  )
}

function Fisiere({ fisiere, setFisiere, adauga }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 8 }}>
      <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}><i className="ti ti-paperclip" /> Atașează
        <input type="file" multiple onChange={adauga} style={{ display: 'none' }} /></label>
      {fisiere.map((f, i) => (
        <span key={i} className="badge badge-gray" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{f.nume}
          <button onClick={() => setFisiere(fisiere.filter((_, j) => j !== i))} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0 }} aria-label="Elimină"><i className="ti ti-x" /></button></span>
      ))}
    </div>
  )
}

function Mesaj({ m, toast, onSterge }) {
  const [tot, setTot] = useState(false)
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
        <span style={{ fontSize: 12, color: 'var(--slate)', marginLeft: 'auto' }}>{dataLunga(m)}</span>
        {onSterge && <button className="btn btn-ghost btn-sm" onClick={onSterge} title="Șterge acest mesaj" style={{ padding: '0 6px' }}><i className="ti ti-trash" /></button>}
      </div>
      <div style={{ fontSize: 12, color: 'var(--slate)', marginBottom: 8 }}>Către: {(m.catre || []).map(numeP).join(', ') || '—'}{(m.cc || []).length > 0 && ` · Cc: ${m.cc.map(numeP).join(', ')}`}</div>
      <div style={{ fontSize: 14, whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.5 }}>{lung ? text.slice(0, 1500) + '…' : text || '(fără text)'}</div>
      {text.length > 1500 && <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => setTot(t => !t)}>{tot ? 'Restrânge' : 'Arată tot'}</button>}
      {(m.atasamente || []).length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          {m.atasamente.map((a, i) => (
            <button key={i} className="btn btn-ghost btn-sm" onClick={() => descarca(i)}><i className="ti ti-paperclip" /> {a.nume} <small style={{ color: 'var(--slate)' }}>{marime(a.marime || 0)}</small></button>
          ))}
        </div>
      )}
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
      if (total.reduce((t, f) => t + f.base64.length, 0) * 0.75 > MAX_ATAS) return toast('Atașamentele depășesc 3 MB în total.', 'error')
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
      const r = await trimiteMesajCasuta({ casutaId: casuta.id, catre, cc, subiect: st.subiect.trim(), text: st.text, atasamente: st.fisiere, semnatura: semn })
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
              <Fisiere fisiere={st.fisiere} setFisiere={(f) => set('fisiere', f)} adauga={adauga} /></div>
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
