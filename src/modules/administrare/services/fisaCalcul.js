// Calculul rândurilor din Fișa lunii: detalii din factură, consum propriu (indexuri subcontor), sumă, linii pentru cartonaș.
import { tipRand } from './cartonas'

export const TIPURI_CARTONAS = [
  { key: 'energie', nume: 'Energie electrică' },
  { key: 'gaz', nume: 'Gaz natural' },
  { key: 'apa', nume: 'Apă' },
  { key: 'internet', nume: 'Internet' },
  { key: 'telefonie', nume: 'Telefonie' },
  { key: 'altul', nume: 'Altă utilitate' },
]
export const CAMPURI_CARTONAS = [
  { key: 'consum', nume: 'Consum și preț unitar', exemplu: '312 kWh × 0,98 lei/kWh' },
  { key: 'indici', nume: 'Indexuri (vechi → nou)', exemplu: 'Index 1.250 → 1.562' },
  { key: 'furnizor', nume: 'Furnizor', exemplu: 'Hidroelectrica' },
  { key: 'perioada', nume: 'Perioada facturii', exemplu: '01.11 – 30.11.2026' },
]
export const SETARE_IMPLICITA = { consum: true, indici: false, furnizor: false, perioada: false }

// Setarea efectivă pentru un tip de utilitate: excepția spațiului, apoi implicitul, apoi valorile de bază.
export const setareCartonas = (cfg, spatiuId, tip) => ({ ...SETARE_IMPLICITA, ...(cfg?.implicit?.[tip] || {}), ...(cfg?.spatii?.[spatiuId]?.[tip] || {}) })

export const num = (v) => {
  if (v === '' || v == null) return null
  const n = Number(String(v).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
const rot = (v) => Math.round(v * 100) / 100
const fmt = (v, z = 2) => Number(v).toLocaleString('ro-RO', { minimumFractionDigits: 0, maximumFractionDigits: z })

// Datele din factură ale unui rând (cele salvate în rând, iar la fișe mai vechi, din factura sursă)
export function detaliiRand(r, facturi = []) {
  const f = r.facturaId ? facturi.find((x) => x.id === r.facturaId) : null
  const grupat = /\(\d+ facturi\)/.test(r.denumire || '')
  const g = (a, b) => (grupat ? null : (r[a] ?? f?.[b] ?? null))
  return {
    tip: tipRand(r, facturi),
    consum: g('consum', 'consum'), unitate: grupat ? '' : (r.unitate || f?.unitateConsum || ''),
    consumKwh: g('consumKwh', 'consumKwh'), pcs: g('pcs', 'pcs'),
    pret: g('pret', 'pretFinalCuTva'), unitPret: grupat ? '' : (r.unitPret || f?.unitatePret || ''),
    idxV: g('idxV', 'indexVechi'), idxN: g('idxN', 'indexNou'),
    sumaFactura: r.sumaFactura ?? (f ? Number(f.totalCuTva) : null),
  }
}

// La gaz prețul e în lei/kWh, iar consumul în mc: cantitatea pentru preț = mc × PCS
export function cantitatePret(det, consum) {
  if (consum == null) return null
  if (det.unitPret === 'lei/kWh' && det.unitate === 'mc') return det.pcs != null ? consum * det.pcs : null
  return consum
}

// Consum propriu din indexurile subcontorului. `vechiImplicit` = indexul nou din ultima fișă trimisă.
export function consumPropriu(r, vechiImplicit = null) {
  const vechi = num(r.cpVechi) ?? num(vechiImplicit)
  const nou = num(r.cpNou)
  const consum = vechi != null && nou != null && nou >= vechi ? Math.round((nou - vechi) * 1000) / 1000 : null
  return { vechi, nou, consum }
}
export function sumaDinConsumPropriu(r, det, vechiImplicit) {
  const cp = consumPropriu(r, vechiImplicit)
  const cant = cantitatePret(det, cp.consum)
  const pret = num(det.pret)
  return cp.consum != null && cant != null && pret != null ? rot(cant * pret) : null
}

// Liniile mici de sub utilitate din cartonaș, după bifele din Administrare
export function liniiDetaliu(r, facturi, set, vechiImplicit) {
  const det = detaliiRand(r, facturi)
  const cp = consumPropriu(r, vechiImplicit)
  const L = []
  if (set.consum) {
    if (cp.consum != null) {
      const cant = cantitatePret(det, cp.consum)
      const pret = num(det.pret)
      if (pret != null && cant != null) {
        const sub = cant !== cp.consum ? `${fmt(cant)} kWh (${fmt(cp.consum)} ${det.unitate})` : `${fmt(cp.consum)} ${det.unitate}`
        L.push(`${sub} × ${fmt(pret, 4)} ${det.unitPret || 'lei/unitate'}`)
      } else L.push(`${fmt(cp.consum)} ${det.unitate || ''} consum propriu`.trim())
    } else if (num(det.pret) != null && num(det.consum) != null) {
      const kwh = det.unitPret === 'lei/kWh' && det.unitate === 'mc' && num(det.consumKwh) != null
      L.push(`${fmt(kwh ? det.consumKwh : det.consum)} ${kwh ? 'kWh' : det.unitate} × ${fmt(det.pret, 4)} ${det.unitPret || 'lei/unitate'}`)
    } else if (num(det.consum) != null) L.push(`${fmt(det.consum)} ${det.unitate || ''}`.trim())
  }
  if (set.indici) {
    const v = cp.consum != null ? cp.vechi : num(det.idxV), n = cp.consum != null ? cp.nou : num(det.idxN)
    if (v != null && n != null) L.push(`Index ${fmt(v, 3)} → ${fmt(n, 3)}`)
  }
  const alte = [set.furnizor ? r.furnizor : '', set.perioada ? r.perioada : ''].filter(Boolean).join(' · ')
  if (alte) L.push(alte)
  return L
}
