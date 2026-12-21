import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getRegistru, getSpatii, getImobile, getEntitatiEmitente, getFacturariLuna, getFacturiUtilitati, getLocuriConsum, getIndexuriPrimite, getFacturariPeStatus, getNecititeVechi, getCasute, getSarcini } from '../../../shared/firebase/firestore'
import { esteActiv, azi } from '../services/registruUtils'
import { facturiAsteptate } from '../services/facturiLipsa'
import { luna0, numeLuna, sumarDeEmis, fmtD } from '../../facturare/services/facturareUtils'
const GraficeDashboard = lazy(() => import('../components/GraficeDashboard')) // se încarcă doar când ajungi la ele
import { SceletCarduri } from '../../../shared/components/Schelet'
import Topbar from '../../../shared/components/Topbar'
import { useAuth } from '../../../shared/context/AuthContext'
import { useMeniu } from '../../../shared/context/MeniuContext'
import { moduleDinCale } from '../../../shared/config/moduleCatalog'

// Butoane de navigare rapidă, grupate logic — fără duplicare de date din alte pagini.
// Rutele și iconițele sunt aliniate cu meniul din Layout.jsx pentru consistență.
const GRUPURI = [
  {
    titlu: 'Zilnic',
    culoare: '#14213D',
    itemi: [
      { to: '/clienti',           icon: 'ti-users',    label: 'Clienți' },
      { to: '/citire',            icon: 'ti-bolt',      label: 'Citire indexuri' },
      { to: '/citire?tab=validare', icon: 'ti-checks', label: 'Validare indexuri' },
      { to: '/spatii',            icon: 'ti-building', label: 'Imobile și spații', desktopOnly: true },
    ],
  },
  {
    titlu: 'Documente',
    culoare: '#8A6D3B',
    itemi: [
      { to: '/nota-calcul',        icon: 'ti-calculator', label: 'Notă calcul' },
      { to: '/citire?tab=nota',    icon: 'ti-droplet',    label: 'Notă către administrație' },
      { to: '/biblioteca',         icon: 'ti-books',      label: 'Arhivă documente' },
      { to: '/contracte',          icon: 'ti-file-text',  label: 'Contracte', desktopOnly: true },
      { to: '/rapoarte',           icon: 'ti-chart-bar',  label: 'Rapoarte', desktopOnly: true },
    ],
  },
  {
    titlu: 'Facturare',
    culoare: '#2F6F4F',
    itemi: [
      { to: '/facturi?tab=lunar',    icon: 'ti-calendar-event', label: 'De emis luna asta', desktopOnly: true },
      { to: '/facturi?tab=indexare', icon: 'ti-trending-up', label: 'Indexare anuală', desktopOnly: true },
      { to: '/facturi?tab=incasari', icon: 'ti-cash', label: 'Încasări', desktopOnly: true },
      { to: '/facturi?tab=utilitati', icon: 'ti-receipt', label: 'Factură utilități', desktopOnly: true },
      { to: '/facturi?tab=istoric', icon: 'ti-files', label: 'Istoric facturi', desktopOnly: true },
    ],
  },
  {
    titlu: 'Administrare',
    culoare: '#6B6B70',
    itemi: [
      { to: '/utilizatori', icon: 'ti-user-cog', label: 'Utilizatori', adminOnly: true, desktopOnly: true },
      { to: '/config',      icon: 'ti-settings',  label: 'Configurare', adminOnly: true, desktopOnly: true },
      
    ],
  },
]


const zileLa = (d) => Math.ceil((new Date(d + 'T12:00:00') - new Date(azi() + 'T12:00:00')) / 86400000)


// ── Elemente grafice (desenate în pagină, fără imagini sau biblioteci) ──
const NAVY = '#14213D', AUR = '#B8975A', AUR_DESCHIS = '#D9BF8A'
const prevLuna = (luna) => { const [y, m] = luna.split('-').map(Number); const d = new Date(y, m - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const lei = (n) => Number(n || 0).toLocaleString('ro-RO', { maximumFractionDigits: 0 })

// Cheia din logoul Rentis
const Cheie = ({ culoare = AUR_DESCHIS, w = 34 }) => (
  <svg width={w} height={Math.round(w * 16 / 40)} viewBox="0 0 40 16" aria-hidden="true" style={{ flexShrink: 0 }}>
    <circle cx="8" cy="8" r="5" fill="none" stroke={culoare} strokeWidth="2" />
    <path d="M13 8h24M30 8v5M35 8v4" stroke={culoare} strokeWidth="2" strokeLinecap="round" fill="none" />
  </svg>
)

// Banda de sus: data, salut, câte lucruri sunt de rezolvat; sub ea linia aurie cu cheie, ca în logo
function Hero({ nume, nr }) {
  const acum = new Date()
  const data = acum.toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long' })
  const h = acum.getHours()
  const salut = h < 11 ? 'Bună dimineața' : h < 18 ? 'Bună ziua' : 'Bună seara'
  const fraza = nr == null ? '\u00A0' : nr === 0 ? 'Nimic urgent azi.' : nr === 1 ? 'Ai un lucru de rezolvat azi.' : `Ai ${nr} lucruri de rezolvat azi.`
  return (
    <div style={{ background: NAVY, borderRadius: 14, padding: '18px 20px 14px', marginBottom: 16, position: 'relative', overflow: 'hidden' }}>
      <svg width="150" height="86" viewBox="0 0 150 86" aria-hidden="true" style={{ position: 'absolute', right: 0, bottom: 0, opacity: .22, pointerEvents: 'none' }}>
        <path d="M2 85V50h20v35M28 85V28h22v57M56 85V42h17v57M80 85V12h28v73M114 85V38h18v47M0 85h150" fill="none" stroke={AUR_DESCHIS} strokeWidth="1.5" />
      </svg>
      <div style={{ position: 'relative', fontSize: 11, letterSpacing: '.18em', textTransform: 'uppercase', color: AUR_DESCHIS }}>{data}</div>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 30, lineHeight: 1.15, color: '#fff', margin: '6px 0 2px' }}>{salut}, {nume}.</div>
      <div style={{ position: 'relative', fontSize: 14, color: 'rgba(255,255,255,.82)', minHeight: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
        {nr > 0 && <span className="dz-puls" aria-hidden="true" />}{fraza}
      </div>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
        <div className="dz-linie" style={{ flex: 1, height: 1, background: AUR, transformOrigin: 'right' }} /><Cheie /><div className="dz-linie" style={{ flex: 1, height: 1, background: AUR, transformOrigin: 'left' }} />
      </div>
    </div>
  )
}

// Cât s-a încasat din ce s-a facturat în luna curentă
function InelIncasari({ luna, facturat, incasat, prec, to, navigate }) {
  const p = facturat > 0 ? Math.min(100, Math.round(incasat / facturat * 100)) : 0
  const R = 38, C = 2 * Math.PI * R
  const delta = prec > 0 && facturat > 0 ? Math.round((facturat - prec) / prec * 100) : null
  return (
    <button onClick={() => navigate(to)} className="dashboard-btn card" style={{ display: 'flex', gap: 16, alignItems: 'center', padding: 16, textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer', width: '100%' }}>
      <svg width="92" height="92" viewBox="0 0 92 92" role="img" aria-label={`${p}% încasat`} style={{ flexShrink: 0 }}>
        <circle cx="46" cy="46" r={R} fill="none" stroke="var(--border)" strokeWidth="8" />
        <circle className="dz-inel" cx="46" cy="46" r={R} fill="none" stroke={AUR} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${C * p / 100} ${C}`} style={{ '--c': C }} transform="rotate(-90 46 46)" />
        <text x="46" y="52" textAnchor="middle" fontSize="19" fontWeight="700" fill="var(--ink)">{facturat > 0 ? `${p}%` : '—'}</text>
      </svg>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12, color: 'var(--slate)', fontWeight: 600 }}>Încasat în {numeLuna(luna)}</div>
        <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--ink)' }}>{lei(incasat)} lei</div>
        <div style={{ fontSize: 12, color: 'var(--slate)' }}>{facturat > 0 ? `din ${lei(facturat)} lei facturat` : 'nicio factură emisă încă'}</div>
        {delta != null && <div style={{ fontSize: 12, marginTop: 3, fontWeight: 600, color: delta >= 0 ? 'var(--green)' : 'var(--red)' }}><i className={`ti ${delta >= 0 ? 'ti-trending-up' : 'ti-trending-down'}`} /> facturat {delta >= 0 ? '+' : '−'}{Math.abs(delta)}% față de {numeLuna(prevLuna(luna)).split(' ')[0].toLowerCase()}</div>}
      </div>
    </button>
  )
}

// Axa următoarelor 30 de zile: contracte care expiră, facturi de plătit, chirii de încasat
function Urmatoarele30({ evenimente, navigate }) {
  const ev = [...evenimente].sort((a, b) => a.zile - b.zile)
  const cand = (z) => z === 0 ? 'azi' : z === 1 ? 'mâine' : `în ${z} zile`
  return (
    <div className="card" style={{ padding: '14px 16px', minWidth: 0 }}>
      <div style={{ fontSize: 12, color: 'var(--slate)', fontWeight: 600, marginBottom: 12 }}>Următoarele 30 de zile</div>
      <div style={{ position: 'relative', height: 22, margin: '0 7px' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 10, height: 2, background: 'var(--border)' }} />
        {ev.map((e, i) => <span key={i} className="dz-pop" title={e.eticheta} style={{ animationDelay: `${500 + i * 120}ms`, position: 'absolute', left: `${Math.min(e.zile, 30) / 30 * 100}%`, top: 4, width: 14, height: 14, marginLeft: -7, borderRadius: '50%', background: e.culoare, border: '2px solid var(--white, #fff)', boxSizing: 'border-box' }} />)}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--slate)', margin: '2px 0 10px' }}><span>azi</span><span>+10</span><span>+20</span><span>+30</span></div>
      {ev.length === 0
        ? <div style={{ fontSize: 13, color: 'var(--slate)' }}>Nimic programat în următoarele 30 de zile.</div>
        : ev.slice(0, 3).map((e, i) => (
          <div key={i} onClick={() => e.to && navigate(e.to)} style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 13, padding: '3px 0', cursor: e.to ? 'pointer' : 'default' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: e.culoare, flexShrink: 0, alignSelf: 'center' }} />
            <span style={{ color: 'var(--slate)', whiteSpace: 'nowrap' }}>{cand(e.zile)}</span><span style={{ minWidth: 0 }}>{e.eticheta}</span>
          </div>
        ))}
    </div>
  )
}

// Scurtături: modulele bifate pentru Acasă în Configurare → Meniu (le alege fiecare)
function Scurtaturi({ lista, navigate }) {
  if (!lista.length) return null
  return (
    <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, marginBottom: 16 }}>
      {lista.map(i => (
        <button key={i.to} onClick={() => navigate(i.to)} className="dashboard-btn"
          style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 7, background: '#fff', border: '1px solid var(--border)', borderRadius: 20, padding: '8px 14px', fontSize: 13, fontWeight: 600, color: 'var(--ink)', cursor: 'pointer', fontFamily: 'inherit' }}>
          <i className={`ti ${i.icon}`} style={{ color: AUR, fontSize: 17 }} /> {i.label}
        </button>
      ))}
    </div>
  )
}

// Montează conținutul abia când ajunge aproape de ecran (graficele nu încetinesc deschiderea paginii)
function CandVizibil({ children, inaltime = 260 }) {
  const ref = useRef(null)
  const [vazut, setVazut] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (vazut || !ref.current) return
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVazut(true); o.disconnect() } }, { rootMargin: '300px' })
    o.observe(ref.current)
    return () => o.disconnect()
  }, [vazut])
  return <div ref={ref} style={{ minHeight: vazut ? undefined : inaltime }}>{vazut && <Suspense fallback={<div style={{ minHeight: inaltime }} />}>{children}</Suspense>}</div>
}

// Indicatori și alerte calculate din datele la care utilizatorul are acces. Fiecare sursă se încarcă independent:
// dacă una eșuează, restul se afișează.
function Alerte({ navigate, vizibil, isAdmin, nume, scurtaturi }) {
  const [d, setD] = useState(null)
  const { user: utilizator, casuteIds } = useAuth()
  const [emailVechi, setEmailVechi] = useState(0)
  // ultimele cifre calculate: apar imediat la deschidere, apoi se actualizează
  const cheieCache = `dash_v1_${utilizator?.uid || ''}`
  const cache = useMemo(() => { try { return JSON.parse(localStorage.getItem(cheieCache) || 'null') } catch { return null } }, [cheieCache])
  const [sarcini, setSarcini] = useState([])
  useEffect(() => { getSarcini().then(l => setSarcini(l.filter(s => s.stare !== 'gata' && s.atribuit?.uid === utilizator?.uid))).catch(() => {}) }, [utilizator?.uid])
  const luna = luna0()

  useEffect(() => { // e-mailuri necitite de peste 2 zile (doar dacă ai acces la E-mail)
    if (!vizibil('comunicare')) return
    let viu = true
    ;(async () => {
      const ids = isAdmin ? (await getCasute()).map(c => c.id) : casuteIds
      const l = await getNecititeVechi(ids, 2)
      if (viu) setEmailVechi(l.length)
    })().catch(() => {})
    return () => { viu = false }
  }, [casuteIds?.join(','), isAdmin])

  useEffect(() => {
    let viu = true
    Promise.allSettled([
      getRegistru('comercial'), getRegistru('rezidential'), getSpatii(), getEntitatiEmitente(), getFacturariLuna(luna),
      getFacturiUtilitati(), getIndexuriPrimite('asteptare'), getImobile(), getFacturariPeStatus('emis'), getLocuriConsum(), getFacturariLuna(prevLuna(luna)),
    ]).then(([a, b, sp, en, fa, fu, ix, im, ne, lc, fp]) => {
      if (!viu) return
      const v = (x) => x.status === 'fulfilled' ? x.value : null
      setD({ comercial: v(a) || [], rezidential: v(b) || [], spatii: v(sp), entitati: v(en) || [], facturate: v(fa) || [], lipsa: facturiAsteptate(v(fu) || [], v(lc) || []), utilitati: v(fu) || [], indexuri: v(ix), imobile: v(im) || [], neincasate: v(ne) || [], precedenta: v(fp) || [] })
    })
    return () => { viu = false }
  }, [])

  const calc = useMemo(() => {
    if (!d) return null
    const contracte = [...d.comercial, ...d.rezidential]
    const active = contracte.filter(esteActiv)
    const exp = active.filter(r => r.dataFinal && r.activManual !== true).map(r => ({ r, zile: zileLa(r.dataFinal) })).filter(x => x.zile >= 0 && x.zile <= 90).sort((x, y) => x.zile - y.zile)
    const expirate = contracte.filter(r => r.activManual == null && r.dataFinal && zileLa(r.dataFinal) < 0 && zileLa(r.dataFinal) >= -60)
      .map(r => ({ r, zile: zileLa(r.dataFinal) })).sort((x, y) => y.zile - x.zile)
    const sumar = sumarDeEmis(d.comercial, luna, d.entitati, d.facturate, isAdmin)
    const ocupate = d.spatii ? d.spatii.filter(s => s.status === 'Ocupat').length : null
    return { active: active.length, exp, expirate, sumar, ocupate, totalSp: d.spatii?.length ?? null }
  }, [d])

  if (!calc) return (
    <div style={{ marginBottom: 28 }}>
      <Hero nume={nume} nr={cache?.nr ?? null} />
      {cache?.luna === luna && vizibil('facturi') && <div style={{ marginBottom: 16 }}><InelIncasari luna={luna} facturat={cache.facturat} incasat={cache.incasat} prec={cache.prec} to="/facturi?tab=incasari" navigate={navigate} /></div>}
      <SceletCarduri n={4} />
    </div>
  )

  const Tile = ({ label, val, sub, culoare, to, icon, i = 0 }) => (
    <button onClick={() => to && navigate(to)} className="dashboard-btn dz-in dz-tile" disabled={!to}
      style={{ animationDelay: `${i * 70}ms`, '--acc': culoare || AUR, textAlign: 'left', padding: '14px 16px', cursor: to ? 'pointer' : 'default', fontFamily: 'inherit' }}>
      <i className={`ti ${icon} dz-tile-ico`} aria-hidden="true" />
      <div style={{ color: 'var(--slate)', fontSize: 12, fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 700, color: culoare || NAVY, marginTop: 4 }}>{val}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--slate)' }}>{sub}</div>}
    </button>
  )

  const Linie = ({ icon, culoare, children, to }) => (
    <div className="dz-in" onClick={() => to && navigate(to)} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid var(--border)', cursor: to ? 'pointer' : 'default', fontSize: 13 }}>
      <i className={`ti ${icon}`} style={{ color: culoare, fontSize: 18 }} /> <div style={{ flex: 1 }}>{children}</div>
      {to && <i className="ti ti-chevron-right" style={{ color: 'var(--slate)' }} />}
    </div>
  )

  const { sumar, exp, expirate } = calc
  const exp30 = exp.filter(x => x.zile <= 30)
  const alerte = []
  if (expirate.length) alerte.push(<Linie key="expirate" icon="ti-alert-triangle" culoare="var(--red)" to="/contracte">
    <strong>{expirate.length}</strong> {expirate.length === 1 ? 'contract a expirat' : 'contracte au expirat'} în ultimele 60 de zile fără prelungire: {expirate.slice(0, 3).map(x => x.r.numar || x.r.nume).join(', ')}{expirate.length > 3 ? '…' : ''}</Linie>)
  if (exp30.length) alerte.push(<Linie key="exp30" icon="ti-clock-exclamation" culoare="var(--red)" to="/contracte">
    <strong>{exp30.length}</strong> {exp30.length === 1 ? 'contract expiră' : 'contracte expiră'} în 30 de zile: {exp30.slice(0, 3).map(x => `${x.r.numar || x.r.nume} (${fmtD(x.r.dataFinal)})`).join(', ')}{exp30.length > 3 ? '…' : ''}</Linie>)
  if (exp.length - exp30.length > 0) alerte.push(<Linie key="exp90" icon="ti-clock" culoare="var(--amber)" to="/contracte">
    <strong>{exp.length - exp30.length}</strong> contracte expiră în 31–90 de zile</Linie>)
  if (vizibil('facturi') && sumar.deEmis > 0) alerte.push(<Linie key="emis" icon="ti-calendar-event" culoare="var(--blue)" to="/facturi?tab=lunar">
    <strong>{sumar.deEmis}</strong> chirii de emis pentru {numeLuna(luna)}</Linie>)
  if (vizibil('facturi') && sumar.indexare > 0) alerte.push(<Linie key="idx" icon="ti-trending-up" culoare="var(--amber)" to="/facturi?tab=indexare">
    <strong>{sumar.indexare}</strong> contracte așteaptă indexarea anuală și nu pot fi facturate</Linie>)
  if (sumar.faraEntitate > 0) alerte.push(<Linie key="fe" icon="ti-building-bank" culoare="var(--amber)" to={isAdmin ? '/firme?tab=date' : '/facturi?tab=lunar'}>
    <strong>{sumar.faraEntitate}</strong> contracte cu facturare activă nu au o firmă emitentă configurată</Linie>)
  const restante = (d.neincasate || []).filter(f => f.dataScadenta && f.dataScadenta < azi())
  if (vizibil('facturi') && restante.length) alerte.push(<Linie key="rest" icon="ti-cash-off" culoare="var(--red)" to="/facturi?tab=incasari">
    <strong>{restante.length}</strong> {restante.length === 1 ? 'factură restantă' : 'facturi restante'} (scadență depășită), în total <strong>{restante.reduce((s, f) => s + (Number(f.total) || 0), 0).toLocaleString('ro-RO', { maximumFractionDigits: 2 })} RON</strong></Linie>)
  if ((d.lipsa?.length ?? 0) > 0) alerte.push(<Linie key="lipsa" icon="ti-mail-off" culoare="var(--amber)" to="/rapoarte?tab=refacturare">
    <strong>{d.lipsa.length}</strong> {d.lipsa.length === 1 ? 'factură așteptată nu a sosit' : 'facturi așteptate nu au sosit'}: {d.lipsa.slice(0, 3).map(x => `${x.loc.furnizor || 'furnizor'} (ultima ${fmtD(x.ultima)})`).join(', ')}{d.lipsa.length > 3 ? '…' : ''}</Linie>)
  if (sarcini.length) {
    const intarz = sarcini.filter(s => s.termen && s.termen < azi()).length
    alerte.push(<Linie key="sarc" icon="ti-checklist" culoare={intarz ? 'var(--red)' : 'var(--blue)'} to="/sarcini">
      <strong>{sarcini.length}</strong> {sarcini.length === 1 ? 'sarcină deschisă' : 'sarcini deschise'} atribuite ție{intarz > 0 && <> · <strong>{intarz}</strong> cu termen depășit</>}</Linie>)
  }
  if ((d.indexuri?.length ?? 0) > 0) alerte.push(<Linie key="ixv" icon="ti-checks" culoare="var(--blue)" to="/citire?tab=validare">
    <strong>{d.indexuri.length}</strong> indexuri primite de la chiriași, de validat</Linie>)

  // facturi de utilități: scadență depășită sau în 30 de zile (doar neplătite)
  const utilNeplatite = vizibil('facturi_utilitati') ? (d.utilitati || []).filter(f => Number(f.totalCuTva) > 0 && !f.plata && f.scadenta && !Number.isNaN(zileLa(f.scadenta))) : []
  const utilRestante = utilNeplatite.filter(f => zileLa(f.scadenta) < 0)
  if (utilRestante.length) alerte.push(<Linie key="utilr" icon="ti-bolt-off" culoare="var(--red)" to="/facturi-utilitati?tab=deplatit">
    <strong>{utilRestante.length}</strong> {utilRestante.length === 1 ? 'factură de utilități are' : 'facturi de utilități au'} scadența depășită</Linie>)
  const util7 = utilNeplatite.filter(f => zileLa(f.scadenta) >= 0 && zileLa(f.scadenta) <= 7)
  if (util7.length) alerte.push(<Linie key="util7" icon="ti-bolt" culoare="var(--amber)" to="/facturi-utilitati?tab=deplatit">
    <strong>{util7.length}</strong> {util7.length === 1 ? 'factură de utilități scadentă' : 'facturi de utilități scadente'} în 7 zile</Linie>)
  if (emailVechi > 0) alerte.push(<Linie key="mailv" icon="ti-mail" culoare="var(--amber)" to="/comunicare">
    <strong>{emailVechi}</strong> {emailVechi === 1 ? 'e-mail necitit' : 'e-mailuri necitite'} de peste 2 zile</Linie>)
  // cele mai grave primele (roșu → galben → albastru)
  const grav = (a) => a.props.culoare === 'var(--red)' ? 0 : a.props.culoare === 'var(--amber)' ? 1 : 2
  alerte.sort((a, b) => grav(a) - grav(b))

  // încasat din facturat, luna curentă
  const facturateLuna = (d.facturate || []).filter(f => f.status === 'emis' || f.status === 'incasat')
  const facturat = facturateLuna.reduce((t, f) => t + (Number(f.total) || 0), 0)
  const incasat = facturateLuna.filter(f => f.status === 'incasat').reduce((t, f) => t + (Number(f.total) || 0), 0)

  // evenimente pe axa următoarelor 30 de zile
  const evenimente = []
  exp.filter(x => x.zile <= 30).forEach(x => evenimente.push({ zile: x.zile, eticheta: `Contractul ${x.r.numar || x.r.nume || ''} expiră`.replace('  ', ' '), culoare: x.zile <= 14 ? '#E24B4A' : '#BA7517', to: '/contracte' }))
  utilNeplatite.filter(f => zileLa(f.scadenta) >= 0 && zileLa(f.scadenta) <= 30).forEach(f => evenimente.push({ zile: zileLa(f.scadenta), eticheta: `${f.furnizor || 'Factură'} de plătit (${lei(f.totalCuTva)} lei)`, culoare: '#BA7517', to: '/facturi-utilitati?tab=deplatit' }))
  if (vizibil('facturi')) {
    const perZi = {}
    ;(d.neincasate || []).filter(f => f.dataScadenta && zileLa(f.dataScadenta) >= 0 && zileLa(f.dataScadenta) <= 30).forEach(f => { const z = zileLa(f.dataScadenta); (perZi[z] ||= []).push(f) })
    Object.entries(perZi).forEach(([z, l]) => evenimente.push({ zile: Number(z), eticheta: `${l.length} ${l.length === 1 ? 'chirie de încasat' : 'chirii de încasat'} (${lei(l.reduce((t, f) => t + (Number(f.total) || 0), 0))} lei)`, culoare: '#1D9E75', to: '/facturi?tab=incasari' }))
  }
  const prec = (d.precedenta || []).filter(f => f.status === 'emis' || f.status === 'incasat').reduce((t, f) => t + (Number(f.total) || 0), 0)
  const arataInel = vizibil('facturi')

  return (
    <div style={{ marginBottom: 28 }}>
      <SalveazaCache cheie={cheieCache} val={{ nr: alerte.length, luna, facturat, incasat, prec }} />
      <Hero nume={nume} nr={alerte.length} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12, marginBottom: 16 }}>
        {arataInel && <InelIncasari luna={luna} facturat={facturat} incasat={incasat} prec={prec} to="/facturi?tab=incasari" navigate={navigate} />}
        <Urmatoarele30 evenimente={evenimente} navigate={navigate} />
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header"><div className="card-title">De rezolvat acum</div></div>
        {alerte.length ? alerte : <div style={{ padding: '14px 16px', fontSize: 13, color: 'var(--green)' }}><i className="ti ti-circle-check" /> Nimic urgent acum.</div>}
      </div>
      <Scurtaturi lista={scurtaturi} navigate={navigate} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 16 }}>
        <Tile i={0} icon="ti-file-text" label="Contracte active" val={calc.active} to="/contracte" culoare={NAVY} />
        {calc.totalSp != null && <Tile i={1} icon="ti-building" label="Ocupare spații" val={calc.totalSp ? `${Math.round(calc.ocupate / calc.totalSp * 100)}%` : '—'} sub={`${calc.ocupate} din ${calc.totalSp} ocupate`} to="/spatii" culoare={NAVY} />}
        <Tile i={2} icon="ti-clock" label="Expiră în 90 de zile" val={exp.length} to="/contracte" culoare={exp30.length ? 'var(--red)' : exp.length ? 'var(--amber)' : NAVY} />
        {vizibil('facturi') && <Tile i={3} icon="ti-receipt" label={`De emis — ${numeLuna(luna)}`} val={sumar.deEmis} to="/facturi?tab=lunar" culoare={AUR} />}
        {vizibil('facturi') && restante.length > 0 && <Tile i={4} icon="ti-cash-off" label="Restanțe" val={`${lei(restante.reduce((t, f) => t + (Number(f.total) || 0), 0))} lei`} sub={`${restante.length} ${restante.length === 1 ? 'factură' : 'facturi'}`} to="/facturi?tab=incasari" culoare="var(--red)" />}
      </div>
      <CandVizibil>
        <GraficeDashboard imobile={d.imobile} spatii={d.spatii} contracte={[...d.comercial, ...d.rezidential]} arataVenituri={vizibil('facturi')} />
      </CandVizibil>
    </div>
  )
}

function SalveazaCache({ cheie, val }) {
  const txt = JSON.stringify(val)
  useEffect(() => { try { localStorage.setItem(cheie, txt) } catch { /* fără spațiu / mod privat */ } }, [cheie, txt])
  return null
}

export default function Dashboard() {
  const navigate = useNavigate()
  const { profile, isAdmin } = useAuth()
  const { vizibil } = useMeniu()
  // Cartonaș vizibil = modulul e vizibil pe acest dispozitiv ȘI e bifat pentru Acasă
  const arata = (cale) => { const m = moduleDinCale(cale); return !m || (vizibil(m.key) && vizibil(m.key, 'h')) }

  const scurtaturi = GRUPURI.flatMap(g => g.itemi).filter(i => arata(i.to) && !(i.adminOnly && !isAdmin))

  return (
    <>
      <Topbar title="Dashboard">
        {vizibil('nota_calcul') && (
          <button className="btn btn-primary btn-sm" onClick={() => navigate('/nota-calcul')}>
            <i className="ti ti-calculator" /> Notă de calcul
          </button>
        )}
        {vizibil('facturi') && (
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/facturi')}>
            <i className="ti ti-receipt" /> Facturare
          </button>
        )}
      </Topbar>

      <div className="content">
        <Alerte navigate={navigate} vizibil={vizibil} isAdmin={isAdmin} nume={profile?.apelativ || profile?.nume || 'Utilizator'} scurtaturi={scurtaturi} />
      </div>

      {/* Butoanele marcate desktopOnly se ascund pe ecrane înguste, consistent cu sidebar-ul */}
      <style>{`
        @media (max-width: 768px) {
          .dashboard-btn-desktop { display: none !important; }
        }
      `}</style>
    </>
  )
}
