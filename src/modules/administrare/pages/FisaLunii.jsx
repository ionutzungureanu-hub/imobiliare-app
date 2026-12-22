import { useEffect, useMemo, useState } from 'react'
import { ref as stRef, uploadBytes } from 'firebase/storage'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { useImobile } from '../../../shared/hooks/useImobile'
import SelectorLocatie from '../../../shared/components/SelectorLocatie'
import { auth, storage } from '../../../shared/firebase/config'
import { getFacturiUtilitati, getFisa, saveFisa, idFisa, getConfigFisa, saveConfigFisa, getFiseSpatiu, getConfigCartonas, getClienti, getFiseLuna, getContoareSpatiu, getCitiriSpatiu2, getRegistru, getEntitatiEmitente, logTrimitere } from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import { dateCartonas, deseneazaPng, mesajCuLinkuri, mesajDoarLinkuri, htmlEmail } from '../services/cartonas'
import { detaliiRand, consumPropriu, sumaDinConsumPropriu, liniiDetaliu, setareCartonas, cantitatePret } from '../services/fisaCalcul'
import { tipRand, CULORI } from '../services/cartonas'
import { confirma } from '../../../shared/components/Confirmare'
import RandGlisabil from '../../../shared/components/RandGlisabil'
import { SceletLista } from '../../../shared/components/Schelet'

const LUNI = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie']
const ETICHETE = { energie: 'Energie electrică', gaz: 'Gaz natural', apa: 'Apă', internet: 'Internet', telefonie: 'Telefonie', altul: 'Altă utilitate' }
const SABLON_IMPLICIT = 'Bună ziua! Vă trimit utilitățile pe {luna} pentru {spatiu}: total {total} lei, de plătit până la {termen}. Mulțumesc!'
const MAX_PDF = 3 * 1024 * 1024

const lei = (v) => (Number(v) || 0).toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const zi = (iso) => (iso ? String(iso).split('T')[0].split('-').reverse().join('.') : '')
const isoZi = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const lunaCurenta = () => isoZi(new Date()).slice(0, 7)
const numeLuna = (l) => { const [a, m] = String(l).split('-'); return LUNI[Number(m) - 1] ? `${LUNI[Number(m) - 1]} ${a}` : l }
const adaugaZile = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoZi(d) }
const nrDin = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0 }
const esteCorectie = (f) => f.tipFactura === 'regularizare' || f.tipFactura === 'storno'
const perioadaText = (f) => (f.perioadaDe && f.perioadaPana ? `${zi(f.perioadaDe).slice(0, 5)} – ${zi(f.perioadaPana)}` : '')
const idCurat = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, '')

const dinFactura = (f) => ({
  id: `f_${f.id}`.slice(0, 60), tip: 'factura', facturaId: f.id, tipServiciu: f.tipServiciu || '',
  denumire: (ETICHETE[f.tipServiciu] || 'Utilitate') + (esteCorectie(f) ? ` (${f.tipFactura})` : ''),
  furnizor: f.furnizor || '', perioada: perioadaText(f), consum: f.consum ?? null, unitate: f.unitateConsum || '',
  suma: Number(f.totalCuTva) || 0,
  // datele din factură, păstrate în rând pentru calcul și cartonaș
  sumaFactura: Number(f.totalCuTva) || 0, pret: f.pretFinalCuTva ?? null, unitPret: f.unitatePret || '', pcs: f.pcs ?? null, consumKwh: f.consumKwh ?? null,
  idxV: f.indexVechi ?? null, idxN: f.indexNou ?? null,
})

const rot2 = (v) => Math.round(v * 100) / 100
const sfarsitLunaUrmatoare = (luna) => { const [a, m] = luna.split('-').map(Number); return isoZi(new Date(a, m + 1, 0)) }

// Calculează suma unui rând din indexuri: consum × preț (la gaz: mc × PCS × preț/kWh)
const calculeazaCitire = (r) => {
  const vechi = r.idxV === '' || r.idxV == null ? null : nrDin(r.idxV)
  const nou = r.idxN === '' || r.idxN == null ? null : nrDin(r.idxN)
  const consum = vechi != null && nou != null && nou >= vechi ? Math.round((nou - vechi) * 1000) / 1000 : null
  const up = r.tipServiciu === 'gaz' && r.unitPret !== 'lei/mc' ? 'lei/kWh' : r.unitPret   // gaz: implicit lei/kWh, cu PCS
  const det = { unitPret: up, unitate: r.unitate, pcs: r.pcs }
  const cant = cantitatePret(det, consum)
  const kwh = up === 'lei/kWh' && r.unitate === 'mc' && r.pcs != null && consum != null ? Math.round(consum * r.pcs * 100) / 100 : null
  const suma = consum != null && cant != null && r.pret != null ? rot2(cant * r.pret) : ''
  return { consum, consumKwh: kwh, suma, cpVechi: vechi, cpNou: nou }
}

// Prețul unitar din ultima factură a imobilului pentru tipul respectiv (nu contează spațiul căruia i-a fost atribuită factura).
// Preferă prețul final cu TVA din factură; dacă lipsește, preț mediu = total ÷ consum.
const pretUltimaFactura = (facturi, imobilId, t) => {
  const ale = facturi.filter((f) => f.imobilId === imobilId && f.tipServiciu === t && !esteCorectie(f))
    .sort((a, b) => String(b.dataEmitere || '').localeCompare(String(a.dataEmitere || '')))
  const cuPret = ale.find((f) => f.pretFinalCuTva != null)
  if (cuPret) return { pret: Number(cuPret.pretFinalCuTva), unitPret: cuPret.unitatePret || '', pcs: cuPret.pcs ?? null, furnizor: cuPret.furnizor || '', data: cuPret.dataEmitere || '', mediu: false }
  for (const f of ale) {
    const total = Number(f.totalCuTva) || 0
    if (t === 'energie' && Number(f.consum) > 0 && total > 0) return { pret: Math.round((total / Number(f.consum)) * 10000) / 10000, unitPret: 'lei/kWh', pcs: null, furnizor: f.furnizor || '', data: f.dataEmitere || '', mediu: true }
    if (t === 'gaz' && Number(f.consumKwh) > 0 && f.pcs != null && total > 0) return { pret: Math.round((total / Number(f.consumKwh)) * 10000) / 10000, unitPret: 'lei/kWh', pcs: f.pcs, furnizor: f.furnizor || '', data: f.dataEmitere || '', mediu: true }
  }
  return null
}

// Toate prețurile disponibile din facturile imobilului pentru un tip (cele mai noi primele), pentru alegere manuală
const optiuniPret = (facturi, imobilId, t) => facturi
  .filter((f) => f.imobilId === imobilId && f.tipServiciu === t)
  .sort((a, b) => String(b.dataEmitere || '').localeCompare(String(a.dataEmitere || '')))
  .map((f) => {
    const total = Number(f.totalCuTva) || 0
    let pret = f.pretFinalCuTva != null ? Number(f.pretFinalCuTva) : null, mediu = false, unitPret = f.unitatePret || ''
    if (pret == null && t === 'energie' && Number(f.consum) > 0 && total > 0) { pret = total / Number(f.consum); mediu = true; unitPret = 'lei/kWh' }
    if (pret == null && t === 'gaz' && Number(f.consumKwh) > 0 && total > 0) { pret = total / Number(f.consumKwh); mediu = true; unitPret = 'lei/kWh' }
    return pret == null ? null : { id: f.id, pret: Math.round(pret * 10000) / 10000, unitPret, pcs: f.pcs ?? null, furnizor: f.furnizor || '', data: f.dataEmitere || '', mediu, corectie: esteCorectie(f) }
  }).filter(Boolean)

// Rânduri din indexurile validate (energie, gaz): prețul = ultima factură a tipului, consumul = diferența dintre indexuri
const randuriDinCitiri = ({ contoare, citiri, facturi, imobilId, spatiuId, luna, anterior, existente }) => {
  const lim = sfarsitLunaUrmatoare(luna)
  const out = []
  for (const c of contoare.filter((x) => x.mod === 'index')) {
    const t = tipRand({ denumire: c.denumire || c.tip || '' })
    if (!['energie', 'gaz'].includes(t)) continue
    if (existente.some((r) => r.contorId === c.id)) continue
    const cit = citiri.filter((x) => x.contorId === c.id && x.mod === 'index' && x.index != null && String(x.data || '') <= lim)
      .sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')))[0]
    if (!cit) continue
    const vechi = anterior[`c:${c.id}`]?.nou ?? anterior[t]?.nou ?? cit.indexPrecedent ?? null
    if (vechi != null && Number(cit.index) === Number(vechi)) continue   // deja calculat într-o fișă trimisă
    const fp = pretUltimaFactura(facturi, imobilId, t)
    const r = {
      id: `c_${c.id}`.slice(0, 60), tip: 'citire', contorId: c.id, tipServiciu: t, denumire: ETICHETE[t], furnizor: fp?.furnizor || '', perioada: '',
      unitate: c.um || '', idxV: vechi, idxN: Number(cit.index),
      pret: fp?.pret ?? null, unitPret: fp?.unitPret || '', pcs: fp?.pcs ?? null, pretData: fp?.data || '', pretMediu: !!fp?.mediu, citireData: cit.data || '',
    }
    out.push({ ...r, ...calculeazaCitire(r) })
  }
  return out
}

export default function FisaLunii() {
  const toast = useToast()
  const { user, isAdmin, canWrite } = useAuth()
  const { imobile, spatii } = useImobile()

  const salvat = (() => { try { return JSON.parse(localStorage.getItem('fisa_sel') || '{}') } catch { return {} } })()
  const [imobilId, setImobilId] = useState(salvat.imobilId || '')
  const [spatiuId, setSpatiuId] = useState(salvat.spatiuId || '')
  const [luna, setLuna] = useState(lunaCurenta())
  const [facturi, setFacturi] = useState([])
  const [fisa, setFisa] = useState(null)       // { randuri, termen, observatii, stare, trimisaLa }
  const [cfg, setCfg] = useState({ sablon: SABLON_IMPLICIT, termenZile: 10 })
  const [incarc, setIncarc] = useState(false)
  const [murdar, setMurdar] = useState(false)
  const [pdf, setPdf] = useState(null)         // { file, url, avertismente }
  const [carton, setCarton] = useState(null)   // { file, url, mesaj, html, fara }
  const [cfgCarton, setCfgCarton] = useState(null)
  const [anterior, setAnterior] = useState({})  // tip utilitate -> { nou, luna }: indexul nou din ultima fișă trimisă
  const [ocupat, setOcupat] = useState('')
  const [altele, setAltele] = useState(false)
  const [detalii, setDetalii] = useState(false)
  const [desch, setDesch] = useState({})        // rânduri deschise (detalii)
  const [sheetAdd, setSheetAdd] = useState(false)
  const [sheetMai, setSheetMai] = useState(false)
  const [editat, setEditat] = useState(false)   // modificări făcute de tine și nesalvate
  const [setari, setSetari] = useState(false)
  const [clienti, setClienti] = useState([])
  const [contoareSp, setContoareSp] = useState([])
  const [contracte, setContracte] = useState([])
  const [entitati, setEntitati] = useState([])
  const [citiriSp, setCitiriSp] = useState([])
  const [fiseLuna, setFiseLuna] = useState([])   // situația lunii pe imobil

  // imobil implicit când e unul singur
  useEffect(() => { if (!imobilId && imobile.length === 1) setImobilId(imobile[0].id) }, [imobile.length])
  const spatiiImobil = useMemo(() => spatii.filter((s) => s.imobilId === imobilId), [spatii, imobilId])
  useEffect(() => { if (spatiuId && !spatiiImobil.some((s) => s.id === spatiuId)) setSpatiuId(spatiiImobil.length === 1 ? spatiiImobil[0].id : '') }, [spatiiImobil])
  useEffect(() => { try { localStorage.setItem('fisa_sel', JSON.stringify({ imobilId, spatiuId })) } catch { /* ignorat */ } }, [imobilId, spatiuId])
  useEffect(() => { getClienti().then(setClienti).catch(() => {}) }, [])
  useEffect(() => { getEntitatiEmitente().then(setEntitati).catch(() => {}) }, [])
  useEffect(() => { getConfigCartonas().then((c) => setCfgCarton(c)).catch(() => {}) }, [])
  useEffect(() => { getConfigFisa().then((c) => c && setCfg((x) => ({ ...x, ...c }))).catch(() => {}) }, [])

  const spatiu = spatii.find((s) => s.id === spatiuId)
  // Tip client: din datele clienților activi ai spațiului (PF dacă nu e altfel); se poate schimba manual pe fișă
  const tipAutoSpatiu = (sp) => {
    const act = (sp?.clienti || []).filter((c) => c.activ !== false).map((c) => clienti.find((x) => x.id === c.clientId)?.tip).filter(Boolean)
    return act.length > 0 && act.every((t) => t === 'PJ') ? 'PJ' : 'PF'
  }
  const tipAuto = tipAutoSpatiu(spatiu)
  const tipClient = fisa?.tipClient || tipAuto
  const pj = tipClient === 'PJ'
  const poateScrie = !!imobilId && canWrite(imobilId)
  const trimisa = fisa?.stare === 'trimisa'
  const editabil = poateScrie && !trimisa

  // facturi candidate: ale spațiului, sau ale imobilului fără spațiu atribuit
  const candidate = useMemo(() => facturi
    .filter((f) => f.imobilId === imobilId && (f.spatiuId === spatiuId || !f.spatiuId))
    .sort((a, b) => String(b.dataEmitere || '').localeCompare(String(a.dataEmitere || ''))), [facturi, imobilId, spatiuId])

  // încărcare fișă (sau propunere nouă: ultima factură de energie și de gaz din jurul lunii)
  useEffect(() => {
    if (!imobilId || !spatiuId) { setFisa(null); return }
    let anulat = false
    ;(async () => {
      setIncarc(true); setPdf(null); setCarton(null); setMurdar(false); setEditat(false); setDesch({})
      try {
        const [fact, existenta, fiseSp, ct, ci, reg] = await Promise.all([getFacturiUtilitati(imobilId), getFisa(imobilId, spatiuId, luna), getFiseSpatiu(imobilId, spatiuId).catch(() => []), getContoareSpatiu(spatiuId).catch(() => []), getCitiriSpatiu2(spatiuId).catch(() => []), Promise.all([getRegistru('comercial'), getRegistru('rezidential')]).then((l) => l.flat()).catch(() => [])])
        if (anulat) return
        setFacturi(fact); setContoareSp(ct); setCitiriSp(ci); setContracte(reg.filter((r) => r.spatiuId === spatiuId))
        // index vechi = indexul nou din ultima fișă TRIMISĂ (oricâte luni în urmă), per tip de utilitate
        const ant = {}
        fiseSp.filter((x) => x.stare === 'trimisa' && String(x.luna) < luna).sort((a, b) => String(b.luna).localeCompare(String(a.luna)))
          .forEach((x) => (x.randuri || []).forEach((r) => {
            if (r.cpNou == null || r.cpNou === '') return
            const t = detaliiRand(r, fact).tip
            if (r.contorId && !ant[`c:${r.contorId}`]) ant[`c:${r.contorId}`] = { nou: r.cpNou, luna: x.luna }
            if (!ant[t]) ant[t] = { nou: r.cpNou, luna: x.luna }
          }))
        setAnterior(ant)
        if (existenta) {
          // fișă în lucru: rândurile din indexuri fără preț primesc prețul din ultima factură
          let schimbat = false
          const rr = (existenta.randuri || []).map((r) => {
            if (existenta.stare === 'trimisa' || r.tip !== 'citire' || r.pret != null) return r
            const fp = pretUltimaFactura(fact, imobilId, r.tipServiciu)
            if (!fp) return r
            schimbat = true
            const n = { ...r, pret: fp.pret, unitPret: fp.unitPret, pcs: fp.pcs, furnizor: fp.furnizor, pretData: fp.data, pretMediu: fp.mediu }
            return { ...n, ...calculeazaCitire(n) }
          })
          setFisa({ ...existenta, randuri: rr }); setIncarc(false)
          if (schimbat) setMurdar(true)
          return
        }
        const de = adaugaZile(`${luna}-01`, -10), pana = adaugaZile(`${luna}-28`, 13)
        const ale = fact.filter((f) => f.imobilId === imobilId && (f.spatiuId === spatiuId || !f.spatiuId) && !esteCorectie(f))
        // energie/gaz: ultima factură din jurul lunii; internet/telefonie: toate facturile emise în luna aleasă, însumate pe furnizor
        const propuseEG = ['energie', 'gaz'].map((t) => ale
          .filter((f) => f.tipServiciu === t && (f.dataEmitere || '') >= de && (f.dataEmitere || '') <= pana)
          .sort((a, b) => String(b.dataEmitere).localeCompare(String(a.dataEmitere)))[0]).filter(Boolean).map(dinFactura)
        const grup = {}
        ale.filter((f) => ['internet', 'telefonie'].includes(f.tipServiciu) && String(f.dataEmitere || '').slice(0, 7) === luna)
          .forEach((f) => { (grup[`${f.tipServiciu}|${f.furnizor}`] ||= []).push(f) })
        const propuseT = Object.values(grup).map((l) => ({
          ...dinFactura(l[0]), id: `f_${l[0].id}`.slice(0, 60),
          denumire: `${ETICHETE[l[0].tipServiciu]}${l.length > 1 ? ` (${l.length} facturi)` : ''}`, perioada: '', consum: null, unitate: '',
          suma: Math.round(l.reduce((a, f) => a + (Number(f.totalCuTva) || 0), 0) * 100) / 100,
        }))
        const dinCitiri = randuriDinCitiri({ contoare: ct, citiri: ci, facturi: fact, imobilId, spatiuId, luna, anterior: ant, existente: [] })
        // calculul se face pe indexuri: factura tipului respectiv rămâne doar sursă de preț (o poți adăuga manual din „Alte facturi”)
        const acoperite = new Set(dinCitiri.map((r) => r.tipServiciu))
        const propuse = [...propuseEG.filter((r) => !acoperite.has(r.tipServiciu)), ...dinCitiri, ...propuseT]
        setFisa({ randuri: propuse, termen: adaugaZile(isoZi(new Date()), Number(cfg.termenZile) || 10), observatii: '', stare: 'draft', nou: true })
        setMurdar(true)
      } catch (e) { toast(mesajEroare(e, 'Încărcare fișă'), 'error') }
      if (!anulat) setIncarc(false)
    })()
    return () => { anulat = true }
  }, [imobilId, spatiuId, luna])

  useEffect(() => {
    if (!imobilId) { setFiseLuna([]); return }
    getFiseLuna(imobilId, luna).then(setFiseLuna).catch(() => setFiseLuna([]))
  }, [imobilId, luna, fisa?.stare, fisa?.total])

  const randuri = fisa?.randuri || []
  const contracteActive = useMemo(() => contracte.filter((r) =>
    r.activManual !== false && (!r.dataStart || r.dataStart <= `${luna}-31`) && (!r.dataFinal || r.dataFinal >= `${luna}-01`)), [contracte, luna])
  const chiriasNume = useMemo(() => {
    const dinSpatiu = (spatiu?.clienti || []).filter((c) => c.activ !== false).map((c) => clienti.find((x) => x.id === c.clientId)?.nume).filter(Boolean)
    if (dinSpatiu.length) return dinSpatiu.join(', ')
    return contracteActive.map((r) => r.nume).filter(Boolean).join(', ')
  }, [spatiu, clienti, contracteActive])
  const total = randuri.reduce((s, r) => s + nrDin(r.suma), 0)
  const modifica = (patch) => { setFisa((f) => ({ ...f, ...patch })); setMurdar(true); setEditat(true); setPdf(null); setCarton(null) }
  const setRand = (id, patch) => modifica({ randuri: randuri.map((r) => (r.id === id ? { ...r, ...patch } : r)) })
  const stergeRand = (id) => modifica({ randuri: randuri.filter((r) => r.id !== id) })
  const adaugaManual = (denumire) => modifica({ randuri: [...randuri, { id: `m_${Date.now()}`, tip: 'manual', denumire, furnizor: '', suma: '' }] })
  const adaugaAsociatie = () => modifica({ randuri: [...randuri, { id: 'asociatie', tip: 'asociatie', denumire: 'Cheltuieli asociație', furnizor: '', suma: '', nota: '' }] })
  const schimbaTip = async (t) => {
    if (t === 'PJ' && randuri.some((r) => r.tip === 'asociatie') && !(await confirma('Firmele nu au cheltuieli de asociație: rândul va fi scos. Continui?'))) return
    modifica({ tipClient: t, randuri: t === 'PJ' ? randuri.filter((r) => r.tip !== 'asociatie') : randuri })
  }
  const adaugaDinIndexuri = () => {
    const noi = randuriDinCitiri({ contoare: contoareSp, citiri: citiriSp, facturi, imobilId, spatiuId, luna, anterior, existente: randuri })
    if (!noi.length) return toast('Nu am găsit indexuri validate noi pentru energie sau gaz.', 'error')
    const acoperite = new Set(noi.map((r) => r.tipServiciu))
    modifica({ randuri: [...randuri.filter((r) => !(r.tip === 'factura' && acoperite.has(r.tipServiciu) && !r.cpNou)), ...noi] })
    toast(`Adăugat din indexuri: ${noi.map((r) => r.denumire).join(', ')}.`)
  }
  const seteazaPret = (r, txt) => editeazaCitire(r, { pretTxt: txt, pret: String(txt).trim() === '' ? null : nrDin(txt), pretMediu: false })
  const preiaPret = (r, o) => editeazaCitire(r, {
    pret: o.pret, pretTxt: String(o.pret).replace('.', ','), unitPret: o.unitPret || r.unitPret, pcs: o.pcs ?? r.pcs,
    furnizor: o.furnizor, pretData: o.data, pretMediu: o.mediu,
  })
  const editeazaCitire = (r, patch) => setRand(r.id, { ...patch, ...calculeazaCitire({ ...r, ...patch }) })
  const adaugaChirie = (c) => {
    const ent = entitati.find((e) => e.nume === c.entitate)
    const baza = String(c.moneda || 'RON') === 'RON' ? Number(c.chirie) || 0 : null
    const tvaProc = c.registru === 'comercial' ? (c.tva !== '' && c.tva != null ? Number(c.tva) : (ent?.tva ?? 21)) : 0
    const tva = baza != null ? rot2(baza * tvaProc / 100) : null
    modifica({ randuri: [{
      id: `ch_${c.id}`.slice(0, 60), tip: 'chirie', tipServiciu: 'altul', contractId: c.id, contractNr: c.numar || '',
      denumire: `Chirie luna ${numeLuna(luna)} conform contract nr. ${c.numar || '—'}`, furnizor: '',
      baza, tvaProc, moneda: c.moneda || 'RON', suma: baza != null ? rot2(baza + tva) : '',
    }, ...randuri] })
  }
  const adaugaFactura = (f) => modifica({ randuri: [...randuri, dinFactura(f)] })
  const dejaInFisa = (f) => randuri.some((r) => r.facturaId === f.id)

  const ataseaza = async (r, file) => {
    if (!file) return
    if (file.type !== 'application/pdf') return toast('Alege un fișier PDF.', 'error')
    if (file.size > MAX_PDF) return toast('PDF-ul depășește 3 MB.', 'error')
    setOcupat('upload')
    try {
      const path = `fise_pdf/${idFisa(spatiuId, luna)}/${idCurat(r.id)}.pdf`
      const snap = await uploadBytes(stRef(storage, path), file, { contentType: 'application/pdf' })
      setRand(r.id, { pdfPath: path, pdfBucket: snap.ref.bucket, pdfNume: file.name })
      toast('PDF atașat.')
    } catch (e) { toast(mesajEroare(e, 'Încărcare PDF'), 'error') }
    setOcupat('')
  }

  const salveaza = async (extra = {}) => {
    const date = { imobilId, spatiuId, luna, randuri, termen: fisa.termen || null, observatii: fisa.observatii || '', total, tipClient, chiriasNume, stare: fisa.stare || 'draft', ...extra }
    if (fisa.trimisaLa && !('trimisaLa' in extra)) date.trimisaLa = fisa.trimisaLa
    await saveFisa(date)
    setFisa((f) => ({ ...f, ...extra, nou: false })); setMurdar(false); setEditat(false)
  }
  const apasaSalveaza = async () => {
    setOcupat('salveaza')
    try { await salveaza(); toast('Fișă salvată.') } catch (e) { toast(mesajEroare(e, 'Salvare'), 'error') }
    setOcupat('')
  }

  const mesaj = (cfg.sablon || SABLON_IMPLICIT)
    .replaceAll('{luna}', numeLuna(luna)).replaceAll('{spatiu}', spatiu?.denumire || '').replaceAll('{total}', lei(total)).replaceAll('{termen}', zi(fisa?.termen) || '—')
  const numeFisier = `Utilitati-${idCurat((spatiu?.denumire || 'spatiu').replace(/\s+/g, '-'))}-${luna}.pdf`

  // pas 1: pregătește PDF-ul (calcul + copiile facturilor)
  const pregateste = async () => {
    if (!randuri.length) return toast('Adaugă cel puțin un rând.', 'error')
    setOcupat('pdf')
    try {
      await salveaza()
      const idToken = await auth.currentUser.getIdToken()
      const r = await fetch('/.netlify/functions/fisa-pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken, fisaId: idFisa(spatiuId, luna) }) })
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || `Eroare ${r.status}`) }
      const av = decodeURIComponent(r.headers.get('x-avertismente') || '')
      const blob = await r.blob()
      setPdf({ file: new File([blob], numeFisier, { type: 'application/pdf' }), url: URL.createObjectURL(blob), avertismente: av })
    } catch (e) { toast(e.message || 'Nu am putut pregăti PDF-ul.', 'error') }
    setOcupat('')
  }

  // pas 2: partajare (separat de pasul 1, ca să fie chiar în gestul apăsării — altfel telefonul poate refuza)
  const trimiteWhatsApp = async () => {
    if (!pdf) return
    try {
      if (navigator.canShare && navigator.canShare({ files: [pdf.file] })) {
        await navigator.share({ files: [pdf.file], text: mesaj })
      } else {
        const a = document.createElement('a'); a.href = pdf.url; a.download = numeFisier; a.click()
        window.open(`https://wa.me/?text=${encodeURIComponent(mesaj)}`, '_blank', 'noopener')
        toast('Telefonul nu permite partajarea fișierului direct: PDF-ul s-a descărcat, atașează-l în WhatsApp.')
      }
    } catch (e) { if (e?.name !== 'AbortError') toast('Nu s-a putut deschide partajarea. Folosește „Descarcă PDF” și „Copiază mesajul”.', 'error') }
  }
  const copiaza = async () => { try { await navigator.clipboard.writeText(mesaj); toast('Mesaj copiat.') } catch { toast('Nu am putut copia mesajul.', 'error') } }
  const descarca = () => { if (!pdf) return; const a = document.createElement('a'); a.href = pdf.url; a.download = numeFisier; a.click() }


  // cartonașul: imagine PNG pentru WhatsApp + mesaj cu linkuri + e-mail HTML (linkurile se deschid fără cont)
  const imobil = imobile.find((i) => i.id === imobilId)
  const pregatesteCarton = async () => {
    if (!randuri.length) return toast('Adaugă cel puțin un rând.', 'error')
    setOcupat('carton')
    try {
      await salveaza()
      const idToken = await auth.currentUser.getIdToken()
      const r = await fetch('/.netlify/functions/factura-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken, fisaId: idFisa(spatiuId, luna) }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || `Eroare ${r.status}`)
      const randuriC = randuri.map((r) => {
        const t = detaliiRand(r, facturi).tip
        return { ...r, detalii: liniiDetaliu(r, facturi, setareCartonas(cfgCarton, spatiuId, t), anterior[t]?.nou ?? null) }
      })
      const date = dateCartonas({ adresa: imobil?.adresa || imobil?.nume || '', spatiu: spatiu?.denumire || '', chirias: chiriasNume, luna: numeLuna(luna), randuri: randuriC, total, linkuri: d.linkuri || {}, facturi })
      const blob = await deseneazaPng(date, '/logo-rentis.png')
      setCarton({
        file: new File([blob], `Cartonas-${idCurat((spatiu?.denumire || 'spatiu').replace(/\s+/g, '-'))}-${luna}.png`, { type: 'image/png' }),
        url: URL.createObjectURL(blob), date,
        mesaj: mesajCuLinkuri(date, 'Bună ziua!') + (fisa?.termen ? `\nDe plătit până la ${zi(fisa.termen)}.` : ''),
        mesajWa: mesajDoarLinkuri(date),
        html: htmlEmail(date, window.location.origin), fara: d.fara || [],
      })
    } catch (e) { toast(e.message || 'Nu am putut pregăti cartonașul.', 'error') }
    setOcupat('')
  }
  // WhatsApp: imaginea + doar linkurile facturilor (fără sume repetate). Dacă nu există linkuri, pleacă numai imaginea.
  const trimiteCarton = async () => {
    if (!carton) return
    try {
      if (navigator.canShare && navigator.canShare({ files: [carton.file] })) await navigator.share(carton.mesajWa ? { files: [carton.file], text: carton.mesajWa } : { files: [carton.file] })
      else {
        const a = document.createElement('a'); a.href = carton.url; a.download = carton.file.name; a.click()
        window.open(carton.mesajWa ? `https://wa.me/?text=${encodeURIComponent(carton.mesajWa)}` : 'https://wa.me/', '_blank', 'noopener')
        toast('Imaginea s-a descărcat: atașeaz-o în WhatsApp.' + (carton.mesajWa ? ' Mesajul cu linkurile e deja scris.' : ''))
      }
    } catch (e) { if (e?.name !== 'AbortError') toast('Nu s-a putut deschide partajarea. Folosește „Descarcă imaginea”.', 'error') }
  }
  const copiazaCarton = async () => { try { await navigator.clipboard.writeText(carton.mesaj); toast('Mesaj copiat.') } catch { toast('Nu am putut copia mesajul.', 'error') } }
  const descarcaCarton = () => { const a = document.createElement('a'); a.href = carton.url; a.download = carton.file.name; a.click() }
  const copiazaEmail = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([carton.html], { type: 'text/html' }), 'text/plain': new Blob([carton.mesaj], { type: 'text/plain' }) })])
      toast('E-mail copiat: lipește-l în mesajul nou din Gmail.')
    } catch { toast('Nu am putut copia. Folosește „Descarcă HTML”.', 'error') }
  }
  const descarcaHtml = () => { const u = URL.createObjectURL(new Blob([carton.html], { type: 'text/html' })); const a = document.createElement('a'); a.href = u; a.download = carton.file.name.replace(/\.png$/, '.html'); a.click() }

  const amTrimis = async () => {
    setOcupat('trimis')
    try {
      await salveaza({ stare: 'trimisa', trimisaLa: new Date().toISOString(), trimisaDe: user?.email || null }); toast(pj ? 'Marcată ca finalizată.' : 'Marcată ca trimisă.')
      if (!pj) logTrimitere({ tip: carton ? 'cartonas' : 'pdf', canal: 'whatsapp', spatiuId, imobilId, clientNume: chiriasNume, detalii: `${numeLuna(luna)} · ${lei(total)} lei` })
    } catch (e) { toast(mesajEroare(e, 'Salvare'), 'error') }
    setOcupat('')
  }
  const redeschide = async () => { try { await salveaza({ stare: 'draft', trimisaLa: null }); setPdf(null) } catch (e) { toast(mesajEroare(e, 'Salvare'), 'error') } }

  const salveazaSetari = async () => {
    try { await saveConfigFisa({ sablon: cfg.sablon || SABLON_IMPLICIT, termenZile: Number(cfg.termenZile) || 10 }); toast('Setări salvate.') } catch (e) { toast(mesajEroare(e, 'Salvare setări'), 'error') }
  }

  // ── Refacturare utilități (firme): doar de vizualizat, sub chirie; nu se trimite ──
  const zec = (v, z, min = 0) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '' : Number(v).toLocaleString('ro-RO', { minimumFractionDigits: min, maximumFractionDigits: z }))
  const refacturari = randuri.filter((r) => r.tip !== 'asociatie' && r.tip !== 'chirie').map((r) => {
    const titlu = `Refacturare utilități (${String(r.denumire).toLowerCase()})`
    const total = `${zec(nrDin(r.suma), 2, 2)} lei`
    if (r.tip !== 'citire') return { id: r.id, titlu, detalii: [], total }
    const gazKwh = r.tipServiciu === 'gaz' && r.unitPret !== 'lei/mc'
    const um = gazKwh ? 'kWh' : (r.unitate || 'kWh')
    return {
      id: r.id, titlu, total,
      detalii: [
        r.idxN != null && r.idxN !== '' ? `Indice contor: ${zec(r.idxN, 3)}` : '',
        r.consum != null ? `${zec(gazKwh ? r.consumKwh : r.consum, 3)} ${um}` : '',
        r.pret != null ? `Preț per ${um}: ${zec(r.pret, 4, 2)} lei` : '',
      ].filter(Boolean),
    }
  })
  // Cadrul albastru: tot ce trebuie transcris în programul de facturare (chirie + refacturare); NU se trimite
  const cadruFirma = { border: `3px solid ${CULORI.navy}`, borderRadius: 4, padding: 12, background: '#E7ECF7', marginBottom: 14 }
  const antetFirma = (
    <div style={{ background: CULORI.navy, color: '#fff', margin: '-12px -12px 12px', padding: '12px 14px', borderBottom: `4px solid ${CULORI.gold}` }}>
      <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: 1, textTransform: 'uppercase', color: CULORI.goldLight }}>Pentru facturare · NU se trimite</div>
      <div style={{ fontWeight: 700, fontSize: 16, marginTop: 3 }}>{chiriasNume || spatiu?.denumire} · {numeLuna(luna)}</div>
    </div>
  )
  const liniiRefacturare = refacturari.length > 0 ? (
    <div style={{ background: '#fff', border: `1px solid ${CULORI.navy}`, borderRadius: 4, overflow: 'hidden' }}>
      {refacturari.map((l, i) => (
        <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '12px 14px', borderTop: i ? `1px solid ${CULORI.border}` : 'none' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: CULORI.navy }}>{l.titlu}</div>
            {l.detalii.map((d, j) => <div key={j} style={{ fontSize: 14, color: CULORI.text, marginTop: 2 }}>{d}</div>)}
          </div>
          <div style={{ fontWeight: 800, fontSize: 16, color: CULORI.navy, whiteSpace: 'nowrap' }}>{l.total}</div>
        </div>
      ))}
    </div>
  ) : null
  // fără rând de chirie: cadrul apare singur, cu refacturarea
  const blocFirma = pj && refacturari.length > 0 ? <div style={cadruFirma}>{antetFirma}{liniiRefacturare}</div> : null

  const card = { background: '#fff', border: '1px solid #e5e5e0', borderRadius: 10, padding: 14, marginBottom: 12 }
  const eticheta = { fontSize: 12, color: '#777', display: 'block', marginBottom: 3 }
  const lipsesc = !fisa?.randuri?.some((r) => r.denumire.startsWith('Energie')) || !fisa?.randuri?.some((r) => r.denumire.startsWith('Gaz'))
  const sageata = { height: 36, width: 36, padding: 0, flexShrink: 0 }

  // navigare între spații și luni, cu avertisment dacă ai modificări nesalvate
  const navigheaza = async (fn) => {
    if (editat && poateScrie && !(await confirma('Ai modificări nesalvate în această fișă. Treci mai departe fără să salvezi?', { eticheta: 'Treci mai departe' }))) return
    fn()
  }
  const idxSp = spatiiImobil.findIndex((s) => s.id === spatiuId)
  const mutaSpatiu = (n) => { const t = spatiiImobil[idxSp + n]; if (t) navigheaza(() => setSpatiuId(t.id)) }
  const mutaLuna = (n) => navigheaza(() => { const [a, m] = luna.split('-').map(Number); const d = new Date(a, m - 1 + n, 1); setLuna(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`) })
  const trimiseNr = spatiiImobil.filter((sp) => fiseLuna.find((x) => x.spatiuId === sp.id)?.stare === 'trimisa').length
  const inchide = () => { setSheetAdd(false); setSheetMai(false) }

  return (
    <>
      <Topbar title="Registru lunar" subtitle="Facturi, indexuri și cheltuieli de asociație: calculezi totalul pe spațiu și lună" />
      <div className="content fl" style={{ maxWidth: 760 }}>
        <div style={{ ...card, padding: 10, marginBottom: 8, display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {spatiiImobil.length > 1 && <button className="btn btn-ghost" aria-label="Spațiul anterior" disabled={idxSp <= 0} onClick={() => mutaSpatiu(-1)} style={sageata}><i className="ti ti-chevron-left" /></button>}
            <div style={{ flex: 1, minWidth: 0 }}>
              <SelectorLocatie imobile={imobile} spatii={spatii} spatiuId={spatiuId} onChange={(i, sp) => { setImobilId(i); setSpatiuId(sp) }} />
            </div>
            {spatiiImobil.length > 1 && <button className="btn btn-ghost" aria-label="Spațiul următor" disabled={idxSp < 0 || idxSp >= spatiiImobil.length - 1} onClick={() => mutaSpatiu(1)} style={sageata}><i className="ti ti-chevron-right" /></button>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button className="btn btn-ghost" aria-label="Luna anterioară" onClick={() => mutaLuna(-1)} style={sageata}><i className="ti ti-chevron-left" /></button>
            <input type="month" aria-label="Luna în care au sosit facturile" value={luna} onChange={(e) => { const v = e.target.value || lunaCurenta(); navigheaza(() => setLuna(v)) }} style={{ flex: 1, minWidth: 0 }} />
            <button className="btn btn-ghost" aria-label="Luna următoare" onClick={() => mutaLuna(1)} style={sageata}><i className="ti ti-chevron-right" /></button>
            {spatiuId && fisa && (
              <select aria-label="Tip client" value={tipClient} disabled={!editabil} onChange={(e) => schimbaTip(e.target.value)} title={fisa.tipClient && fisa.tipClient !== tipAuto ? 'Ales manual' : ''} style={{ width: 'auto', flexShrink: 0 }}>
                <option value="PF">PF</option>
                <option value="PJ">PJ</option>
              </select>
            )}
          </div>
          {spatiuId && chiriasNume && <div style={{ fontSize: 12, color: '#666' }}>Chiriaș: <strong>{chiriasNume}</strong> · {pj ? 'Firmă' : 'Persoană fizică'}</div>}
          {imobilId && spatiiImobil.length > 1 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#666', marginBottom: 5 }}><span>Situația lunii {numeLuna(luna)}</span><span>{trimiseNr} din {spatiiImobil.length} {trimiseNr === 1 ? 'trimis' : 'trimise'}</span></div>
              <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
                {spatiiImobil.map((sp) => {
                  const fl = fiseLuna.find((x) => x.spatiuId === sp.id)
                  const gata = fl?.stare === 'trimisa'
                  const curent = sp.id === spatiuId
                  return (
                    <button key={sp.id} onClick={() => sp.id !== spatiuId && navigheaza(() => setSpatiuId(sp.id))} aria-pressed={curent}
                      title={`${sp.denumire}: ${!fl ? 'necompletat' : gata ? 'trimis' : 'în lucru'}${fl ? ` · ${lei(fl.total)} lei` : ''}`}
                      style={{ flex: '0 0 auto', minWidth: 36, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '6px 10px', fontSize: 13, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', borderRadius: 8,
                        border: curent ? '2px solid #14213D' : '1px solid transparent',
                        background: gata ? '#e8f5e9' : fl ? '#fff4d6' : '#f0f0ec', color: gata ? '#2e7d32' : fl ? '#a15c00' : '#777' }}>
                      {sp.denumire}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {!spatiuId && <div className="empty"><i className="ti ti-checklist" /><p>Alege locația.</p></div>}
        {spatiuId && incarc && <SceletLista randuri={4} />}

        {spatiuId && !incarc && fisa && (
          <>
            {!poateScrie && <div style={{ ...card, background: '#fff8e6' }}>Ai doar drept de vizualizare pe acest imobil. Fișa poate fi completată de cine are nivel de operare.</div>}
            {trimisa && (
              <div style={{ ...card, background: '#e8f5e9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span>✓ {pj ? 'Finalizată' : 'Trimisă'} pe {zi(fisa.trimisaLa)} {fisa.trimisaLa ? new Date(fisa.trimisaLa).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                {poateScrie && <button className="btn btn-ghost btn-sm" onClick={redeschide}>Redeschide</button>}
              </div>
            )}

            {randuri.map((r) => {
              const f = r.facturaId ? facturi.find((x) => x.id === r.facturaId) : null
              const fara = r.tip === 'factura' && f && !f.pdfPath
              const det = detaliiRand(r, facturi)
              const areConsum = r.tip === 'factura' && ['energie', 'gaz'].includes(det.tip)
              const vechiImpl = anterior[det.tip]?.nou ?? null
              const cp = consumPropriu(r, vechiImpl)
              const sumaF = det.sumaFactura
              const difera = sumaF != null && Math.abs(nrDin(r.suma) - sumaF) > 0.005
              const fn = (v, z = 5) => Number(v).toLocaleString('ro-RO', { maximumFractionDigits: z })
              const dinFact = [
                det.idxV != null && det.idxN != null ? `index ${fn(det.idxV, 3)} → ${fn(det.idxN, 3)}` : '',
                det.consum != null ? `consum ${fn(det.consum, 3)} ${det.unitate || ''}${det.unitPret === 'lei/kWh' && det.unitate === 'mc' && det.consumKwh != null ? ` (${fn(det.consumKwh, 2)} kWh)` : ''}` : '',
                det.pret != null ? `preț ${fn(det.pret)} ${det.unitPret || 'lei/unitate'}` : '',
                sumaF != null ? `total factură ${lei(sumaF)} lei` : '',
              ].filter(Boolean)
              const editeazaCp = (camp, v) => {
                const nou = { ...r, cpVechi: r.cpVechi ?? vechiImpl ?? '', [camp]: v }
                const patch = { cpVechi: nou.cpVechi, [camp]: v }
                const sNoua = sumaDinConsumPropriu(nou, det, vechiImpl)
                if (sNoua != null) patch.suma = sNoua
                setRand(r.id, patch)
              }
              const revino = () => setRand(r.id, { cpVechi: null, cpNou: null, suma: sumaF ?? r.suma })
              // rândurile din indexuri incomplete se deschid singure, ca să vezi ce lipsește
              const deschis = desch[r.id] ?? (r.tip === 'citire' && (r.consum == null || r.pret == null))
              const comuta = () => setDesch((d) => ({ ...d, [r.id]: !deschis }))
              const subtitlu = [r.furnizor, r.perioada, r.consum != null && r.consum !== '' ? `${r.consum} ${r.unitate || ''}` : ''].filter(Boolean).join(' · ')
              const chirieFirma = r.tip === 'chirie' && pj
              return (
                <div key={r.id} style={chirieFirma ? cadruFirma : undefined}>
                {chirieFirma && antetFirma}
                <div style={{ marginBottom: chirieFirma ? 0 : 8, borderRadius: chirieFirma ? 4 : 10, overflow: 'hidden' }}>
                <RandGlisabil onSterge={editabil ? () => stergeRand(r.id) : null} eticheta="Scoate rândul">
                <div style={{ background: '#fff', border: chirieFirma ? `1px solid ${CULORI.navy}` : '1px solid #e5e5e0', borderRadius: chirieFirma ? 4 : 10, padding: '10px 12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button onClick={comuta} aria-expanded={deschis} aria-label={`Detalii ${r.denumire}`} style={{ border: 'none', background: 'none', padding: 0, width: 24, height: 32, cursor: 'pointer', color: '#777', flexShrink: 0 }}>
                      <i className={`ti ${deschis ? 'ti-chevron-down' : 'ti-chevron-right'}`} />
                    </button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {r.tip === 'manual'
                        ? <input value={r.denumire} disabled={!editabil} onChange={(e) => setRand(r.id, { denumire: e.target.value })} style={{ fontWeight: 600, width: '100%' }} placeholder="Serviciu" />
                        : <div style={{ fontWeight: 600, fontSize: 14, overflowWrap: 'anywhere' }}>{r.denumire}</div>}
                    </div>
                    {editabil
                      ? <input inputMode="decimal" value={r.suma} placeholder="0,00" aria-label={`Sumă ${r.denumire}`} onChange={(e) => setRand(r.id, { suma: e.target.value })} style={{ width: 92, textAlign: 'right', fontSize: 16, fontWeight: 700, flexShrink: 0 }} />
                      : <div style={{ fontWeight: 700, fontSize: 16 }}>{lei(r.suma)}</div>}
                    <span style={{ fontSize: 12, color: '#999' }}>lei</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#777', marginTop: 2, paddingLeft: 32, display: 'flex', flexWrap: 'wrap', gap: '0 8px' }}>
                    {subtitlu && <span>{subtitlu}</span>}
                    {r.tip === 'factura' && (fara ? <span style={{ color: '#a15c00' }}>⚠ fără PDF salvat</span> : <span style={{ color: '#2e7d32' }}>✓ PDF</span>)}
                    {f && f.validare?.stare !== 'OK' && <span style={{ color: '#a15c00' }}>⚠ de verificat</span>}
                    {difera && <span style={{ color: '#a15c00' }}>modificat</span>}
                    {r.tip === 'citire' && (r.consum == null || r.pret == null) && <span style={{ color: '#a15c00' }}>⚠ incomplet</span>}
                    {r.tip === 'chirie' && (r.baza != null
                      ? <span>Chirie {lei(r.baza)} lei{r.tvaProc ? ` + TVA ${r.tvaProc}%` : ''}</span>
                      : <span style={{ color: '#a15c00' }}>Contractul e în {r.moneda}: introdu suma în lei.</span>)}
                    {r.tip === 'manual' && (r.pdfPath
                      ? <span style={{ color: '#2e7d32' }}>✓ PDF atașat ({r.pdfNume || 'fișier'})</span>
                      : editabil && <label style={{ color: '#1f5fa8', cursor: 'pointer' }}>+ PDF
                          <input type="file" accept="application/pdf" style={{ display: 'none' }} onChange={(e) => ataseaza(r, e.target.files?.[0])} /></label>)}
                  </div>
                  {deschis && (
                    <div style={{ paddingLeft: 32, marginTop: 8 }}>
                      {r.tip === 'citire' && (
                        <div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 8 }}>
                            <div><label style={eticheta}>Index vechi</label>
                              <input inputMode="decimal" disabled={!editabil} value={r.idxV ?? ''} onChange={(e) => editeazaCitire(r, { idxV: e.target.value })} style={{ width: '100%' }} /></div>
                            <div><label style={eticheta}>Index nou{r.citireData ? ` (${zi(r.citireData)})` : ''}</label>
                              <input inputMode="decimal" disabled={!editabil} value={r.idxN ?? ''} onChange={(e) => editeazaCitire(r, { idxN: e.target.value })} style={{ width: '100%' }} /></div>
                            <div><label style={eticheta}>Preț ({r.tipServiciu === 'gaz' && r.unitPret === 'lei/mc' ? 'lei/mc' : 'lei/kWh'})</label>
                              <input inputMode="decimal" disabled={!editabil} placeholder="ex. 1,64" value={r.pretTxt ?? (r.pret != null ? String(r.pret).replace('.', ',') : '')} onChange={(e) => seteazaPret(r, e.target.value)} style={{ width: '100%' }} /></div>
                          </div>
                          {r.tipServiciu === 'gaz' && editabil && (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 8, marginTop: 8 }}>
                              <div><label style={eticheta}>Prețul e în</label>
                                <select value={r.unitPret === 'lei/mc' ? 'lei/mc' : 'lei/kWh'} onChange={(e) => editeazaCitire(r, { unitPret: e.target.value })} style={{ width: '100%' }}>
                                  <option value="lei/kWh">lei/kWh (cu PCS)</option><option value="lei/mc">lei/mc</option></select></div>
                              {r.unitPret !== 'lei/mc' && <div><label style={eticheta}>PCS (kWh/mc)</label>
                                <input inputMode="decimal" value={r.pcsTxt ?? (r.pcs != null ? String(r.pcs).replace('.', ',') : '')} onChange={(e) => editeazaCitire(r, { pcsTxt: e.target.value, pcs: String(e.target.value).trim() === '' ? null : nrDin(e.target.value) })} style={{ width: '100%' }} /></div>}
                            </div>
                          )}
                          {editabil && (() => {
                            const opt = optiuniPret(facturi, imobilId, r.tipServiciu)
                            return (
                              <div style={{ marginTop: 8 }}>
                                <label style={eticheta}>Preia prețul dintr-o factură</label>
                                <select value="" onChange={(e) => { const o = opt.find((x) => x.id === e.target.value); if (o) preiaPret(r, o) }} style={{ width: '100%' }}>
                                  <option value="">{opt.length ? 'Alege factura…' : 'Nicio factură cu preț pentru acest tip'}</option>
                                  {opt.map((o) => <option key={o.id} value={o.id}>{zi(o.data)} · {o.furnizor} · {String(o.pret).replace('.', ',')} {o.unitPret || 'lei/kWh'}{o.mediu ? ' (mediu)' : ''}{o.corectie ? ' (regularizare)' : ''}</option>)}
                                </select>
                              </div>
                            )
                          })()}
                          <div style={{ fontSize: 12, marginTop: 6, color: r.consum != null && r.pret != null ? '#2e7d32' : '#a15c00' }}>
                            {r.consum != null && r.pret != null
                              ? `${Number(r.consum).toLocaleString('ro-RO', { maximumFractionDigits: 3 })} ${r.unitate || ''}${r.consumKwh != null ? ` (${Number(r.consumKwh).toLocaleString('ro-RO', { maximumFractionDigits: 2 })} kWh)` : ''} × ${Number(r.pret).toLocaleString('ro-RO', { maximumFractionDigits: 4 })} ${r.unitPret || 'lei/kWh'} = ${lei(r.suma)} lei`
                              : r.idxV == null || r.idxV === '' ? 'Completează indexul vechi.' : r.consum == null ? 'Indexul nou e mai mic decât cel vechi.' : r.pret == null ? 'Completează prețul pe unitate sau alege-l dintr-o factură.' : r.unitPret !== 'lei/mc' && r.tipServiciu === 'gaz' ? 'Completează PCS-ul.' : ''}
                            {r.pret != null && r.pretData && <span style={{ color: '#777' }}> · preț {r.pretMediu ? 'mediu ' : ''}din factura {r.furnizor ? `${r.furnizor} ` : ''}din {zi(r.pretData)}</span>}
                          </div>
                        </div>
                      )}
                      {r.tip === 'asociatie' && (
                        <input value={r.nota || ''} disabled={!editabil} onChange={(e) => setRand(r.id, { nota: e.target.value })}
                          placeholder="Notă (doar pentru evidență), ex. apă caldă, rece, gunoi" style={{ width: '100%', fontSize: 13 }} />
                      )}
                      {r.tip === 'factura' && dinFact.length > 0 && <div style={{ fontSize: 12, color: '#666' }}>Din factură: {dinFact.join(' · ')}</div>}
                      {r.tip === 'factura' && !areConsum && ['internet', 'telefonie'].includes(det.tip) && <div style={{ fontSize: 12, color: '#777', marginTop: 6 }}>Sumă fixă: o poți modifica în câmpul de sus.</div>}
                      {areConsum && (
                        <details open={cp.nou != null} style={{ marginTop: 8 }}>
                          <summary style={{ fontSize: 13, cursor: 'pointer', color: '#1f5fa8' }}>Consum propriu (indexurile subcontorului){cp.consum != null ? ` · ${fn(cp.consum, 3)} ${det.unitate || ''}` : ''}</summary>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 8 }}>
                            <div><label style={eticheta}>Index vechi{r.cpVechi == null && vechiImpl != null ? ` (din fișa trimisă ${numeLuna(anterior[det.tip].luna)})` : ''}</label>
                              <input inputMode="decimal" disabled={!editabil} value={r.cpVechi ?? vechiImpl ?? ''} onChange={(e) => editeazaCp('cpVechi', e.target.value)} style={{ width: '100%' }} /></div>
                            <div><label style={eticheta}>Index nou</label>
                              <input inputMode="decimal" disabled={!editabil} value={r.cpNou ?? ''} onChange={(e) => editeazaCp('cpNou', e.target.value)} style={{ width: '100%' }} /></div>
                          </div>
                          {cp.vechi != null && cp.nou != null && cp.nou < cp.vechi && <div style={{ fontSize: 12, color: '#9b2c2c', marginTop: 6 }}>Indexul nou e mai mic decât cel vechi.</div>}
                          {cp.consum != null && sumaDinConsumPropriu(r, det, vechiImpl) == null && <div style={{ fontSize: 12, color: '#a15c00', marginTop: 6 }}>Factura nu are preț unitar{det.unitPret === 'lei/kWh' && det.unitate === 'mc' ? ' sau PCS' : ''}: introdu suma manual.</div>}
                          {cp.consum != null && sumaDinConsumPropriu(r, det, vechiImpl) != null && <div style={{ fontSize: 12, color: '#2e7d32', marginTop: 6 }}>Suma calculată: {fn(cp.consum, 3)} {det.unitate} × {fn(det.pret)} {det.unitPret} = {lei(sumaDinConsumPropriu(r, det, vechiImpl))} lei</div>}
                        </details>
                      )}
                      {editabil && (
                        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 10 }}>
                          {r.tip === 'factura' && (difera || r.cpNou != null) && <button className="btn btn-ghost btn-sm" onClick={revino}>Revino la factură</button>}
                          <button className="btn btn-ghost btn-sm" style={{ color: '#9b2c2c' }} onClick={() => stergeRand(r.id)}><i className="ti ti-x" /> Scoate rândul</button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                </RandGlisabil>
                </div>
                {chirieFirma && liniiRefacturare}
                </div>
              )
            })}
            {!randuri.some((r) => r.tip === 'chirie') && blocFirma}
            {randuri.length === 0 && <div style={{ ...card, color: '#777' }}>Nicio factură adăugată încă. Adaugă rânduri cu butonul de mai jos.</div>}
            {fisa.nou && lipsesc && <div style={{ fontSize: 13, color: '#a15c00', marginBottom: 10 }}>⏳ Nu a sosit încă factura de {!randuri.some((r) => r.denumire.startsWith('Energie')) ? 'energie' : ''}{!randuri.some((r) => r.denumire.startsWith('Energie')) && !randuri.some((r) => r.denumire.startsWith('Gaz')) ? ' și ' : ''}{!randuri.some((r) => r.denumire.startsWith('Gaz')) ? 'gaz' : ''} pentru această lună. Poți adăuga una veche din „Adaugă” sau trimite oricum.</div>}

            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              {editabil && <button className="btn btn-ghost" style={{ flex: 1, height: 40 }} onClick={() => setSheetAdd(true)}><i className="ti ti-plus" /> Adaugă</button>}
              <button className="btn btn-ghost" style={{ flex: 2, minWidth: 0, height: 40, color: '#666' }} aria-expanded={detalii} onClick={() => setDetalii((v) => !v)}>Termen {zi(fisa.termen) || '—'} · Detalii <i className={`ti ${detalii ? 'ti-chevron-up' : 'ti-chevron-down'}`} /></button>
            </div>
            {detalii && (
              <div style={{ ...card, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
                <div><label style={eticheta}>Termen de plată</label>
                  <input type="date" value={fisa.termen || ''} disabled={!editabil} onChange={(e) => modifica({ termen: e.target.value })} style={{ width: '100%' }} /></div>
                <div><label style={eticheta}>Observații în PDF (opțional)</label>
                  <input value={fisa.observatii || ''} disabled={!editabil} onChange={(e) => modifica({ observatii: e.target.value })} placeholder="ex. contul pentru plată" style={{ width: '100%' }} /></div>
              </div>
            )}

            {poateScrie && !pj && carton && (
              <div style={card}>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>Cartonaș gata</div>
                {carton.fara.length > 0 && <div style={{ fontSize: 12, color: '#a15c00', marginBottom: 8 }}>⚠ Fără link (nu au PDF salvat): {carton.fara.join(', ')}</div>}
                <img src={carton.url} alt="Cartonaș" style={{ width: '100%', maxWidth: 300, border: '1px solid #e5e5e0', borderRadius: 8, display: 'block', marginBottom: 10 }} />
                <div style={{ fontSize: 13, background: '#f8f9fb', padding: 10, borderRadius: 6, whiteSpace: 'pre-wrap', marginBottom: 10, wordBreak: 'break-all' }}>{carton.mesajWa || 'La WhatsApp pleacă doar imaginea (nicio factură nu are link).'}</div>
                {!trimisa && <button className="btn btn-primary" style={{ background: '#2e7d32' }} disabled={!!ocupat} onClick={amTrimis}>✓ Am trimis</button>}
              </div>
            )}
          </>
        )}

        {spatiuId && !incarc && fisa && (
          <div className="fl-bara">
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: poateScrie ? 8 : 0 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#666', letterSpacing: '.04em' }}>TOTAL DE PLATĂ</span>
              <span style={{ fontWeight: 800, fontSize: 22 }}>{lei(total)} lei</span>
            </div>
            {poateScrie && pj && (
              <>
                <div style={{ fontSize: 12, color: '#777', marginBottom: 6 }}>Firmă: doar calcul, nu se trimite cartonaș sau PDF.</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-ghost" style={{ flex: 1, height: 42 }} disabled={!!ocupat || !murdar} onClick={apasaSalveaza}>Salvează</button>
                  {!trimisa && <button className="btn btn-primary" style={{ flex: 2, height: 42, background: '#2e7d32' }} disabled={!!ocupat || !randuri.length} onClick={amTrimis}>✓ Marchează finalizată</button>}
                </div>
              </>
            )}
            {poateScrie && !pj && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-ghost" style={{ flex: 1, height: 42 }} disabled={!!ocupat || !murdar} onClick={apasaSalveaza}>Salvează</button>
                {carton
                  ? <button className="btn btn-primary" style={{ flex: 2, height: 42 }} onClick={trimiteCarton}><i className="ti ti-brand-whatsapp" /> Trimite pe WhatsApp</button>
                  : <button className="btn btn-primary" style={{ flex: 2, height: 42 }} disabled={!!ocupat || !randuri.length} onClick={pregatesteCarton}>{ocupat === 'carton' ? 'Se pregătește…' : 'Pregătește cartonașul'}</button>}
                <button className="btn btn-ghost" aria-label="Mai multe" style={{ height: 42, width: 42, padding: 0 }} onClick={() => setSheetMai(true)}><i className="ti ti-dots" /></button>
              </div>
            )}
          </div>
        )}

        {sheetAdd && editabil && (
          <div className="modal-overlay" onClick={inchide}>
            <div className="modal-box" style={{ padding: 16, maxWidth: 480 }} role="dialog" aria-label="Adaugă în fișă" onClick={(e) => e.stopPropagation()}>
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>Adaugă în fișă</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {contracteActive.filter((c) => !randuri.some((r) => r.contractId === c.id)).map((c) => (
                  <button key={c.id} className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={() => { adaugaChirie(c); inchide() }}><i className="ti ti-home" /> Chirie{contracteActive.length > 1 ? ` (${c.numar || c.nume})` : ''}</button>
                ))}
                <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={() => { adaugaDinIndexuri(); inchide() }}><i className="ti ti-gauge" /> Din indexuri</button>
                {!pj && !randuri.some((r) => r.tip === 'asociatie') && <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={() => { adaugaAsociatie(); inchide() }}><i className="ti ti-building-community" /> Asociație</button>}
                <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={() => { adaugaManual('Internet'); inchide() }}><i className="ti ti-wifi" /> Internet</button>
                <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={() => { adaugaManual('Apă (administrator bloc)'); inchide() }}><i className="ti ti-droplet" /> Apă</button>
                <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={() => { adaugaManual('Altele'); inchide() }}><i className="ti ti-receipt" /> Alt cost</button>
              </div>
              <button className="btn btn-ghost" style={{ width: '100%', height: 44, marginTop: 8, justifyContent: 'space-between' }} aria-expanded={altele} onClick={() => setAltele((v) => !v)}><span><i className="ti ti-mail" /> Alte facturi din e-mail</span><i className={`ti ${altele ? 'ti-chevron-up' : 'ti-chevron-down'}`} /></button>
              {altele && (
                <div style={{ marginTop: 8 }}>
                  {candidate.filter((f) => !dejaInFisa(f)).slice(0, 12).map((f) => (
                    <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid #eee', fontSize: 13 }}>
                      <span>{zi(f.dataEmitere)} · {ETICHETE[f.tipServiciu] || 'Utilitate'} · {f.furnizor}{esteCorectie(f) ? ` (${f.tipFactura})` : ''} · {lei(f.totalCuTva)} lei</span>
                      <button className="btn btn-ghost btn-sm" onClick={() => { adaugaFactura(f); inchide() }}>Adaugă</button>
                    </div>
                  ))}
                  {candidate.filter((f) => !dejaInFisa(f)).length === 0 && <div style={{ color: '#777', fontSize: 13 }}>Nicio altă factură pentru acest spațiu.</div>}
                </div>
              )}
              <button className="btn btn-ghost" style={{ width: '100%', height: 40, marginTop: 10, color: '#666' }} onClick={inchide}>Închide</button>
            </div>
          </div>
        )}

        {sheetMai && poateScrie && !pj && (
          <div className="modal-overlay" onClick={inchide}>
            <div className="modal-box" style={{ padding: 16, maxWidth: 480 }} role="dialog" aria-label="Mai multe acțiuni" onClick={(e) => e.stopPropagation()}>
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>Mai multe</div>
              <div style={{ display: 'grid', gap: 8 }}>
                {carton && <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} disabled={!!ocupat} onClick={() => { pregatesteCarton(); inchide() }}><i className="ti ti-refresh" /> Pregătește din nou cartonașul</button>}
                {carton && <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={() => { copiazaCarton(); inchide() }}><i className="ti ti-copy" /> Copiază mesajul complet (e-mail)</button>}
                {carton && <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={() => { descarcaCarton(); inchide() }}><i className="ti ti-download" /> Descarcă imaginea</button>}
                {carton && <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={() => { copiazaEmail(); inchide() }}><i className="ti ti-mail" /> Copiază e-mail</button>}
                {carton && <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={() => { descarcaHtml(); inchide() }}><i className="ti ti-code" /> Descarcă HTML</button>}
                <div style={{ borderTop: '1px solid #eee', paddingTop: 8, fontSize: 12, color: '#777' }}>PDF cu calculul și copiile facturilor</div>
                <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} disabled={!!ocupat || !randuri.length} onClick={pregateste}><i className="ti ti-file-type-pdf" /> {ocupat === 'pdf' ? 'Se pregătește…' : pdf ? 'Pregătește din nou PDF-ul' : 'Pregătește PDF-ul'}</button>
                {pdf && (
                  <>
                    <div style={{ fontSize: 13, color: '#2e7d32' }}>✓ PDF gata ({Math.round(pdf.file.size / 1024)} KB)</div>
                    {pdf.avertismente && <div style={{ fontSize: 12, color: '#a15c00' }}>⚠ {pdf.avertismente}</div>}
                    <button className="btn btn-primary" style={{ height: 44 }} onClick={trimiteWhatsApp}><i className="ti ti-brand-whatsapp" /> Trimite PDF-ul pe WhatsApp</button>
                    <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={copiaza}><i className="ti ti-copy" /> Copiază mesajul</button>
                    <a className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} href={pdf.url} target="_blank" rel="noreferrer"><i className="ti ti-eye" /> Vezi PDF</a>
                    <button className="btn btn-ghost" style={{ height: 44, justifyContent: 'flex-start' }} onClick={descarca}><i className="ti ti-download" /> Descarcă PDF</button>
                    {!trimisa && <button className="btn btn-primary" style={{ height: 44, background: '#2e7d32' }} disabled={!!ocupat} onClick={() => { amTrimis(); inchide() }}>✓ Am trimis (PDF)</button>}
                  </>
                )}
              </div>
              <button className="btn btn-ghost" style={{ width: '100%', height: 40, marginTop: 10, color: '#666' }} onClick={inchide}>Închide</button>
            </div>
          </div>
        )}

        {isAdmin && (
          <div style={{ marginTop: 20 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => setSetari((v) => !v)}><i className="ti ti-settings" /> Setări mesaj {setari ? '▲' : '▼'}</button>
            {setari && (
              <div style={{ ...card, marginTop: 8 }}>
                <label style={eticheta}>Textul mesajului. Poți folosi: {'{luna}'} {'{spatiu}'} {'{total}'} {'{termen}'}</label>
                <textarea rows={4} style={{ width: '100%' }} value={cfg.sablon || ''} onChange={(e) => setCfg((x) => ({ ...x, sablon: e.target.value }))} />
                <label style={{ ...eticheta, marginTop: 8 }}>Termen de plată implicit (zile de la trimitere)</label>
                <input type="number" min={1} max={60} value={cfg.termenZile} onChange={(e) => setCfg((x) => ({ ...x, termenZile: e.target.value }))} style={{ width: 100 }} />
                <div style={{ marginTop: 10 }}><button className="btn btn-primary btn-sm" onClick={salveazaSetari}>Salvează setările</button></div>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}
