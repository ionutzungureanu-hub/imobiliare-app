import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { useImobile } from '../../../shared/hooks/useImobile'
import { auth } from '../../../shared/firebase/config'
import {
  getFacturiUtilitati, confirmaFactura, getConfigFacturiEmail, saveConfigFacturiEmail, updateFacturaUtilitati, getRulareFacturi, addLocConsum,
} from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import { CATEGORII } from './LocuriConsum'
import { confirma as dialogConfirmare } from '../../../shared/components/Confirmare'
import { SceletTabel } from '../../../shared/components/Schelet'

const nf = (v, z = 2) => (v === null || v === undefined || v === '' || isNaN(v) ? '–' : Number(v).toLocaleString('ro-RO', { minimumFractionDigits: 0, maximumFractionDigits: z }))
const zi = (iso) => (iso ? iso.split('-').reverse().join('.') : '–')
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const PRESETURI = [
  { k: '40', et: 'Ultimele 40 de zile' },
  { k: 'luna', et: 'Luna aceasta' },
  { k: 'luna_trecuta', et: 'Luna trecută' },
  { k: 'interval', et: 'Interval ales' },
]
const perioadaPreset = (k) => {
  const acum = new Date()
  if (k === 'luna') return { de: iso(new Date(acum.getFullYear(), acum.getMonth(), 1)), pana: iso(acum) }
  if (k === 'luna_trecuta') return { de: iso(new Date(acum.getFullYear(), acum.getMonth() - 1, 1)), pana: iso(new Date(acum.getFullYear(), acum.getMonth(), 0)) }
  const d = new Date(acum); d.setDate(d.getDate() - 40)
  return { de: iso(d), pana: iso(acum) }
}
const esteCorectie = (f) => f.tipFactura === 'regularizare' || f.tipFactura === 'storno'
const IMPLICIT_CFG = {
  expeditori: ['ppcgroup.com', 'ppcenergy.ro', 'engie.ro', 'novapg.ro', 'hidroelectrica.ro', 'premierenergy.ro'],
  redirectionari: [],
  subiecteIgnorate: ['Plati inregistrate', 'Actualizare conditii', 'Bilanțul', 'Bright Friday', 'Contractul tau', 'Transmitere documente contractuale'],
  zileIstoric: 40,
}
const linii = (a) => (a || []).join('\n')
const dinLinii = (t) => String(t || '').split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean)
const deVerificat = (f) => f.validare?.stare !== 'OK'

const useMobil = () => {
  const [m, setM] = useState(() => window.innerWidth <= 768)
  useEffect(() => { const h = () => setM(window.innerWidth <= 768); window.addEventListener('resize', h); return () => window.removeEventListener('resize', h) }, [])
  return m
}

export default function FacturiUtilitati({ incorporat = false } = {}) {
  const mobil = useMobil()
  const [importDeschis, setImportDeschis] = useState(false)   // telefon: cardul de import e restrâns
  const [filtreDeschise, setFiltreDeschise] = useState(false) // telefon: filtrele secundare sunt sub buton
  const toast = useToast()
  const { isAdmin } = useAuth()
  const { imobile, spatii } = useImobile()
  const [facturi, setFacturi] = useState([])
  const [incarc, setIncarc] = useState(true)
  const [fImobil, setFImobil] = useState('')
  const [fCateg, setFCateg] = useState('')
  const [fStare, setFStare] = useState('')
  const [fDe, setFDe] = useState('')
  const [fPana, setFPana] = useState('')
  const [deschis, setDeschis] = useState(null)
  const [atribuie, setAtribuie] = useState(null) // { f, imobilId, spatiuId, memoreaza }
  const [salv, setSalv] = useState(false)

  // setări import
  const [setari, setSetari] = useState(null) // text pe câmpuri
  const [setariDeschise, setSetariDeschise] = useState(false)
  const deschideSetari = async () => {
    setSetariDeschise((v) => !v)
    if (setari) return
    try {
      const c = { ...IMPLICIT_CFG, ...((await getConfigFacturiEmail()) || {}) }
      setSetari({ expeditori: linii(c.expeditori), redirectionari: linii(c.redirectionari), subiecteIgnorate: linii(c.subiecteIgnorate), zileIstoric: c.zileIstoric })
    } catch (e) { toast(mesajEroare(e, 'Citire setări'), 'error') }
  }
  const salveazaSetari = async () => {
    const exp = dinLinii(setari.expeditori)
    if (!exp.length) return toast('Lista expeditorilor nu poate fi goală.', 'error')
    const zile = Math.round(Number(setari.zileIstoric))
    if (!(zile >= 1 && zile <= 400)) return toast('Zilele de istoric: între 1 și 400.', 'error')
    try {
      await saveConfigFacturiEmail({ expeditori: exp, redirectionari: dinLinii(setari.redirectionari), subiecteIgnorate: dinLinii(setari.subiecteIgnorate), zileIstoric: zile })
      toast('Setări salvate. Se aplică la următoarea rulare.')
    } catch (e) { toast(mesajEroare(e, 'Salvare setări'), 'error') }
  }

  // import
  const [preset, setPreset] = useState('40')
  const [imp, setImp] = useState(() => perioadaPreset('40'))
  const [rulare, setRulare] = useState(null)
  const timer = useRef(null)

  const incarca = async () => {
    setIncarc(true)
    try { setFacturi(await getFacturiUtilitati()) } catch (e) { toast(mesajEroare(e, 'Încărcare facturi'), 'error') }
    setIncarc(false)
  }
  useEffect(() => { if (imobile.length || isAdmin) incarca(); else setIncarc(false) }, [imobile.length])
  useEffect(() => () => clearInterval(timer.current), [])

  const numeImobil = (id) => imobile.find((i) => i.id === id)?.nume
  const numeSpatiu = (id) => spatii.find((s) => s.id === id)?.denumire

  const lista = useMemo(() => facturi
    .filter((f) => !fImobil || f.imobilId === fImobil)
    .filter((f) => !fCateg || f.tipServiciu === fCateg)
    .filter((f) => !fDe || (f.dataEmitere || '') >= fDe)
    .filter((f) => !fPana || (f.dataEmitere || '') <= fPana)
    .filter((f) => {
      if (fStare === 'de_verificat') return deVerificat(f) && f.stareConfirmare !== 'confirmata'
      if (fStare === 'neatribuite') return !f.imobilId
      if (fStare === 'neconfirmate') return f.stareConfirmare !== 'confirmata'
      return true
    })
    .sort((a, b) => String(b.dataEmitere || '').localeCompare(String(a.dataEmitere || ''))), [facturi, fImobil, fCateg, fStare, fDe, fPana])

  const nrVerificat = facturi.filter((f) => deVerificat(f) && f.stareConfirmare !== 'confirmata').length
  const nrNeatribuite = facturi.filter((f) => !f.imobilId).length
  const nrNeconfirmate = facturi.filter((f) => f.stareConfirmare !== 'confirmata').length

  const deschidePdf = async (f) => {
    try {
      const idToken = await auth.currentUser.getIdToken()
      const r = await fetch('/.netlify/functions/facturi-pdf', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken, facturaId: f.id }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || `Eroare ${r.status}`)
      window.open(d.url, '_blank', 'noopener')
    } catch (e) { toast(e.message, 'error') }
  }
  const confirma = async (f) => {
    try { await confirmaFactura(f.id); setFacturi((x) => x.map((y) => (y.id === f.id ? { ...y, stareConfirmare: 'confirmata' } : y))) }
    catch (e) { toast(mesajEroare(e, 'Confirmare'), 'error') }
  }
  const confirmaOk = async () => {
    const de = lista.filter((f) => !deVerificat(f) && f.stareConfirmare !== 'confirmata' && f.imobilId)
    if (!de.length) return toast('Nu sunt facturi OK neconfirmate în lista curentă.', 'error')
    if (!(await dialogConfirmare(`Confirmi ${de.length} facturi cu validare OK?`))) return
    try { for (const f of de) await confirmaFactura(f.id); toast(`${de.length} facturi confirmate.`); await incarca() }
    catch (e) { toast(mesajEroare(e, 'Confirmare'), 'error') }
  }

  const salveazaAtribuire = async () => {
    const { f, imobilId, spatiuId, memoreaza } = atribuie
    if (!imobilId) return toast('Alege imobilul.', 'error')
    setSalv(true)
    try {
      let locConsumId = f.locConsumId || null
      if (memoreaza) {
        const cod = f.locConsum?.cod || '', pod = f.locConsum?.pod || ''
        if (!cod && !pod && !f.codClient) toast('Factura nu are cod de loc de consum/POD/client: nu pot memora legătura.', 'error')
        else {
          const ref = await addLocConsum({
            imobilId, spatiuId: spatiuId || '', categorie: f.tipServiciu === 'altul' ? 'energie' : f.tipServiciu, furnizor: (f.furnizor || '').split(' ')[0],
            codLocConsum: cod, pod, codClient: f.codClient || '', nrContract: '', titular: f.titular || '', adresa: f.locConsum?.adresa || '', observatii: 'Creat din factura ' + f.id, activ: true,
          })
          locConsumId = ref.id
        }
      }
      await updateFacturaUtilitati(f.id, { imobilId, spatiuId: spatiuId || null, locConsumId })
      toast('Factură atribuită.'); setAtribuie(null); await incarca()
    } catch (e) { toast(mesajEroare(e, 'Atribuire'), 'error') }
    setSalv(false)
  }

  // ── import din Gmail (doar admin) ──
  const alegePreset = (k) => { setPreset(k); if (k !== 'interval') setImp(perioadaPreset(k)) }
  const urmareste = (id) => {
    clearInterval(timer.current)
    let erori = 0
    timer.current = setInterval(async () => {
      try {
        const r = await getRulareFacturi(id)
        if (r) setRulare(r)
        if (r && r.stare !== 'in_curs') {
          clearInterval(timer.current)
          setTimeout(incarca, 4000) // lasă timp procesării Claude
          setTimeout(incarca, 20000)
        }
      } catch { if (++erori > 5) clearInterval(timer.current) }
    }, 3000)
  }
  const importa = async () => {
    if (!imp.de || !imp.pana || imp.de > imp.pana) return toast('Alege o perioadă validă.', 'error')
    setRulare({ stare: 'in_curs', trimise: 0, sarite: 0, erori: 0, pornire: true })
    try {
      const idToken = await auth.currentUser.getIdToken()
      const r = await fetch('/.netlify/functions/facturi-ruleaza', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken, de: imp.de, pana: imp.pana }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) {
        if (r.status === 409 && d.id) { urmareste(d.id); return toast(d.error, 'error') }
        throw new Error(d.error || `Eroare ${r.status}`)
      }
      urmareste(d.id)
    } catch (e) { setRulare({ stare: 'eroare', mesaj: e.message }) }
  }

  const nrFiltreActive = [fImobil, fCateg, fDe, fPana].filter(Boolean).length
  const th = { textAlign: 'left', whiteSpace: 'nowrap' }
  const chip = (activ) => ({ cursor: 'pointer', padding: '4px 10px', borderRadius: 14, border: '1px solid #ccc', background: activ ? '#1f3a5f' : '#fff', color: activ ? '#fff' : '#333', fontSize: 13 })
  const categ = (k) => CATEGORII.find((c) => c.k === k)

  return (
    <>
      {!incorporat && <Topbar title="Facturi utilități" subtitle="Facturi primite pe e-mail, citite automat și validate">
        <button className="btn btn-ghost btn-sm" onClick={incarca}><i className="ti ti-refresh" /> Reîncarcă</button>
      </Topbar>}
      <div className={incorporat ? undefined : 'content'}>
        {incorporat && !mobil && <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}><button className="btn btn-ghost btn-sm" onClick={incarca}><i className="ti ti-refresh" /> Reîncarcă</button></div>}
        {isAdmin && mobil && !importDeschis && (
          <button className="card" onClick={() => setImportDeschis(true)} style={{ marginBottom: 12, padding: '12px 16px', width: '100%', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
            <i className="ti ti-mail-down" /> <b style={{ flex: 1 }}>Importă facturi din e-mail</b>
            {rulare?.stare === 'in_curs' && <span style={{ fontSize: 12, color: '#777' }}>se importă…</span>}
            <i className="ti ti-chevron-down" />
          </button>
        )}
        {isAdmin && (!mobil || importDeschis) && (
          <div className="card" style={{ marginBottom: 16, padding: 16 }}>
            <div style={{ fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center' }}>
              <span style={{ flex: 1 }}><i className="ti ti-mail-down" /> Importă facturi din e-mail</span>
              {mobil && <button className="btn btn-ghost btn-sm" onClick={() => setImportDeschis(false)} aria-label="Restrânge"><i className="ti ti-chevron-up" /></button>}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <select value={preset} onChange={(e) => alegePreset(e.target.value)}>
                {PRESETURI.map((p) => <option key={p.k} value={p.k}>{p.et}</option>)}
              </select>
              <input type="date" value={imp.de} disabled={preset !== 'interval'} onChange={(e) => setImp((x) => ({ ...x, de: e.target.value }))} />
              <span>–</span>
              <input type="date" value={imp.pana} disabled={preset !== 'interval'} onChange={(e) => setImp((x) => ({ ...x, pana: e.target.value }))} />
              <button className="btn btn-primary btn-sm" disabled={rulare?.stare === 'in_curs'} onClick={importa}>
                <i className="ti ti-download" /> {rulare?.stare === 'in_curs' ? 'Se importă…' : 'Importă acum'}
              </button>
            </div>
            <div style={{ color: '#777', fontSize: 12, marginTop: 6 }}>
              Se caută în căsuța utilitatioasiu@gmail.com e-mailurile de la furnizori din perioadă. Facturile deja importate nu se dublează. Importul automat rulează oricum zilnic la 07:00.
            </div>
            <div style={{ marginTop: 10 }}>
              <button className="btn btn-ghost btn-sm" onClick={deschideSetari}><i className="ti ti-settings" /> Setări import e-mail {setariDeschise ? '▲' : '▼'}</button>
            </div>
            {setariDeschise && setari && (
              <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 12 }}>
                <div>
                  <label style={{ fontWeight: 600, fontSize: 13 }}>Furnizori (domenii sau adrese expeditor)</label>
                  <textarea rows={6} style={{ width: '100%' }} value={setari.expeditori} onChange={(e) => setSetari((x) => ({ ...x, expeditori: e.target.value }))} />
                  <div style={{ fontSize: 12, color: '#777' }}>Câte unul pe rând, ex. novapg.ro</div>
                </div>
                <div>
                  <label style={{ fontWeight: 600, fontSize: 13 }}>Adrese de pe care redirecționezi</label>
                  <textarea rows={6} style={{ width: '100%' }} value={setari.redirectionari} onChange={(e) => setSetari((x) => ({ ...x, redirectionari: e.target.value }))} />
                  <div style={{ fontSize: 12, color: '#777' }}>E-mailurile redirecționate de aici sunt citite ca facturi (ex. contul Yahoo)</div>
                </div>
                <div>
                  <label style={{ fontWeight: 600, fontSize: 13 }}>Subiecte ignorate</label>
                  <textarea rows={6} style={{ width: '100%' }} value={setari.subiecteIgnorate} onChange={(e) => setSetari((x) => ({ ...x, subiecteIgnorate: e.target.value }))} />
                  <div style={{ fontSize: 12, color: '#777' }}>Mesajele cu aceste cuvinte în subiect sunt sărite</div>
                </div>
                <div>
                  <label style={{ fontWeight: 600, fontSize: 13 }}>Zile de istoric la rularea automată</label>
                  <input type="number" min={1} max={400} value={setari.zileIstoric} onChange={(e) => setSetari((x) => ({ ...x, zileIstoric: e.target.value }))} />
                  <div style={{ marginTop: 12 }}><button className="btn btn-primary btn-sm" onClick={salveazaSetari}>Salvează setările</button></div>
                </div>
              </div>
            )}
            {rulare && (
              <div style={{ marginTop: 10, padding: 10, borderRadius: 6, background: rulare.stare === 'eroare' ? '#fdecea' : rulare.stare === 'terminat' ? '#e8f5e9' : '#eef3fa', fontSize: 13 }}>
                {rulare.stare === 'in_curs' && <>⏳ În curs… trimise la procesare: <b>{rulare.trimise || 0}</b>, deja importate: {rulare.sarite || 0}{rulare.erori ? `, erori: ${rulare.erori}` : ''}</>}
                {rulare.stare === 'terminat' && <>✅ Gata. Trimise la procesare: <b>{rulare.trimise}</b>, deja importate: {rulare.sarite}{rulare.erori ? `, erori: ${rulare.erori}` : ''}. Lista se actualizează în câteva secunde.</>}
                {rulare.stare === 'eroare' && <>❌ {rulare.mesaj || 'Eroare la import.'}{rulare.trimise ? ` (trimise înainte de eroare: ${rulare.trimise})` : ''}</>}
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: mobil ? 'nowrap' : 'wrap', overflowX: mobil ? 'auto' : undefined, alignItems: 'center', marginBottom: 12, paddingBottom: mobil ? 2 : 0 }}>
          <span style={{ ...chip(!fStare), flexShrink: 0 }} onClick={() => setFStare('')}>Toate ({facturi.length})</span>
          <span style={{ ...chip(fStare === 'de_verificat'), flexShrink: 0 }} onClick={() => setFStare('de_verificat')}>⚠ De verificat ({nrVerificat})</span>
          <span style={{ ...chip(fStare === 'neconfirmate'), flexShrink: 0 }} onClick={() => setFStare('neconfirmate')}>Neconfirmate ({nrNeconfirmate})</span>
          {isAdmin && <span style={{ ...chip(fStare === 'neatribuite'), flexShrink: 0 }} onClick={() => setFStare('neatribuite')}>Fără imobil ({nrNeatribuite})</span>}
        </div>
        {mobil && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => setFiltreDeschise(v => !v)} aria-expanded={filtreDeschise}>
              <i className="ti ti-filter" /> Filtre{nrFiltreActive > 0 ? ` (${nrFiltreActive})` : ''} <i className={`ti ti-chevron-${filtreDeschise ? 'up' : 'down'}`} />
            </button>
            {nrFiltreActive > 0 && <button className="btn btn-ghost btn-sm" onClick={() => { setFImobil(''); setFCateg(''); setFDe(''); setFPana('') }}>Șterge filtrele</button>}
            <span style={{ flex: 1 }} />
            <button className="btn btn-ghost btn-sm" onClick={incarca} aria-label="Reîncarcă"><i className="ti ti-refresh" /></button>
          </div>
        )}
        {(!mobil || filtreDeschise) && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12, flexDirection: mobil ? 'column' : 'row', ...(mobil ? { alignItems: 'stretch' } : {}) }}>
            <select value={fImobil} onChange={(e) => setFImobil(e.target.value)}>
              <option value="">Toate imobilele</option>
              {imobile.map((i) => <option key={i.id} value={i.id}>{i.nume}</option>)}
            </select>
            <select value={fCateg} onChange={(e) => setFCateg(e.target.value)}>
              <option value="">Toate serviciile</option>
              {CATEGORII.map((c) => <option key={c.k} value={c.k}>{c.et}</option>)}
            </select>
            <label style={{ fontSize: 13 }}>Emise între <input type="date" value={fDe} onChange={(e) => setFDe(e.target.value)} /> și <input type="date" value={fPana} onChange={(e) => setFPana(e.target.value)} /></label>
          </div>
        )}
        {(!mobil || fStare === 'neconfirmate') && (
          <div style={{ marginBottom: 12 }}>
            <button className="btn btn-ghost btn-sm" onClick={confirmaOk}><i className="ti ti-checks" /> Confirmă toate cele OK</button>
          </div>
        )}

        <div className="card" style={{ overflowX: 'auto' }}>
          {incarc ? <SceletTabel randuri={5} coloane={5} /> : lista.length === 0 ? (
            <div className="empty"><i className="ti ti-mail-opened" /><p>Nicio factură pentru filtrele alese.</p></div>
          ) : (
            <table className="tabel-carduri">
              <thead><tr>
                <th style={th}>Emisă</th><th style={th}>Furnizor</th><th style={th}>Serviciu</th><th style={th}>Imobil / spațiu</th>
                <th style={th}>Nr. factură</th><th style={th}>Perioadă</th><th style={th}>Index vechi → nou</th>
                <th style={th}>Consum</th><th style={th}>Preț</th><th style={th}>Total (lei)</th><th style={th}>Stare</th><th />
              </tr></thead>
              <tbody>
                {lista.map((f) => {
                  const ver = deVerificat(f)
                  const conf = f.stareConfirmare === 'confirmata'
                  const open = deschis === f.id
                  return (
                    <Fragment key={f.id}>
                      <tr onClick={() => setDeschis(open ? null : f.id)} style={{ cursor: 'pointer', background: ver && !conf ? '#fffaf0' : undefined }}>
                        <td data-label="Emisă" data-mobil={open ? undefined : 'ascuns'}>{zi(f.dataEmitere)}</td>
                        <td data-label="Furnizor">{f.furnizor || '–'}</td>
                        <td data-label="Serviciu"><i className={`ti ${categ(f.tipServiciu)?.ic || 'ti-file'}`} /> {categ(f.tipServiciu)?.et || f.tipServiciu || '–'}{esteCorectie(f) && <span className="badge badge-amber" style={{ marginLeft: 6 }}>{f.tipFactura}</span>}</td>
                        <td data-label="Imobil / spațiu">{f.imobilId ? <>{numeImobil(f.imobilId) || '?'}<div style={{ fontSize: 12, color: '#777' }}>{numeSpatiu(f.spatiuId) || 'Întreg imobilul'}</div></> : <span className="badge badge-red">Neatribuită</span>}</td>
                        <td data-label="Nr. factură" data-mobil={open ? undefined : 'ascuns'}>{[f.serie, f.nrFactura].filter(Boolean).join(' ') || f.idFactura || '–'}</td>
                        <td data-label="Perioadă" data-mobil={open ? undefined : 'ascuns'} style={{ whiteSpace: 'nowrap' }}>{zi(f.perioadaDe)} – {zi(f.perioadaPana)}</td>
                        <td data-label="Index vechi → nou" data-mobil={open ? undefined : 'ascuns'}>{f.indexVechi != null || f.indexNou != null ? `${nf(f.indexVechi, 0)} → ${nf(f.indexNou, 0)}` : '–'}</td>
                        <td data-label="Consum" data-mobil={open ? undefined : 'ascuns'}>{nf(f.consum)} {f.unitateConsum || ''}{f.tipServiciu === 'gaz' && f.consumKwh != null && <div style={{ fontSize: 12, color: '#777' }}>{nf(f.consumKwh)} kWh</div>}</td>
                        <td data-label="Preț" data-mobil={open ? undefined : 'ascuns'}>{f.pretFinalCuTva != null ? `${nf(f.pretFinalCuTva, 5)} ${f.unitatePret || ''}` : '–'}</td>
                        <td data-label="Total (lei)" style={{ textAlign: 'right' }}><b>{nf(f.totalCuTva)}</b></td>
                        <td data-label="Stare">
                          {conf ? <span className="badge badge-green">Confirmată</span> : ver ? <span className="badge badge-amber" title={(f.validare?.motive || []).join('\n')}>De verificat</span> : <span className="badge badge-blue">OK</span>}
                        </td>
                        <td data-label="" style={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                          {isAdmin && !f.imobilId && <button className="btn btn-primary btn-sm" onClick={() => setAtribuie({ f, imobilId: '', spatiuId: '', memoreaza: true })}>Atribuie</button>}
                          {f.pdfPath && <button className="btn btn-ghost btn-sm" title="Deschide factura originală (PDF)" onClick={() => deschidePdf(f)}><i className="ti ti-file-type-pdf" /></button>}
                          {!conf && f.imobilId && <button className="btn btn-ghost btn-sm" onClick={() => confirma(f)}><i className="ti ti-check" /> Confirmă</button>}
                        </td>
                      </tr>
                      {open && (
                        <tr><td data-gol colSpan={12} style={{ background: '#f8f9fb', fontSize: 13 }}>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 8, padding: 6 }}>
                            <div><b>Scadență:</b> {zi(f.scadenta)}</div>
                            <div><b>Loc consum:</b> {f.locConsum?.cod || f.locConsum?.pod || '–'}</div>
                            <div><b>Adresă:</b> {f.locConsum?.adresa || '–'}</div>
                            <div><b>Cod client:</b> {f.codClient || '–'}</div>
                            <div><b>Total fără TVA:</b> {nf(f.totalFaraTva)}</div>
                            <div><b>Preț energie fără TVA:</b> {f.pretEnergieFaraTva != null ? nf(f.pretEnergieFaraTva, 5) : '–'}</div>
                            {f.tipServiciu === 'gaz' && <div><b>PCS:</b> {f.pcs ?? '–'}</div>}
                            <div><b>Fișier:</b> {f.atasament || '–'}</div>
                            <div><b>Model:</b> {f.model || '–'}</div>
                            {f.observatii && <div style={{ gridColumn: '1/-1' }}><b>Observații:</b> {f.observatii}</div>}
                            {(f.validare?.motive || []).length > 0 && <div style={{ gridColumn: '1/-1', color: '#a15c00' }}><b>De verificat:</b> {f.validare.motive.join(' · ')}</div>}
                          </div>
                        </td></tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {atribuie && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setAtribuie(null)}>
          <div className="modal-box" style={{ width: 520, maxWidth: '96vw' }}>
            <div className="modal-head">
              <h3>Atribuie factura unui imobil</h3>
              <button className="modal-close" onClick={() => setAtribuie(null)}><i className="ti ti-x" /></button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: 13, color: '#555' }}>
                {atribuie.f.furnizor} · {atribuie.f.locConsum?.adresa || atribuie.f.locConsum?.cod || atribuie.f.codClient || '—'} · {nf(atribuie.f.totalCuTva)} lei
              </p>
              <div className="form-group">
                <label>Imobil</label>
                <select value={atribuie.imobilId} onChange={(e) => setAtribuie((a) => ({ ...a, imobilId: e.target.value, spatiuId: '' }))}>
                  <option value="">— alege —</option>{imobile.map((i) => <option key={i.id} value={i.id}>{i.nume}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Spațiu (opțional)</label>
                <select value={atribuie.spatiuId} onChange={(e) => setAtribuie((a) => ({ ...a, spatiuId: e.target.value }))}>
                  <option value="">Întreg imobilul</option>
                  {spatii.filter((s) => s.imobilId === atribuie.imobilId).map((s) => <option key={s.id} value={s.id}>{s.denumire}</option>)}
                </select>
              </div>
              <label style={{ fontSize: 13 }}>
                <input type="checkbox" checked={atribuie.memoreaza} onChange={(e) => setAtribuie((a) => ({ ...a, memoreaza: e.target.checked }))} /> Memorează locul de consum (facturile viitoare se leagă automat)
              </label>
            </div>
            <div className="modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: 12 }}>
              <button className="btn btn-ghost" onClick={() => setAtribuie(null)}>Renunță</button>
              <button className="btn btn-primary" disabled={salv} onClick={salveazaAtribuire}>{salv ? 'Se salvează…' : 'Salvează'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
