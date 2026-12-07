// Frecvența cu care se primesc facturile pe un loc de consum + starea lunii („De primit”).
// Sursa unică: locurile de consum (furnizor + imobil + cod) și facturile primite (legate prin loc de consum / cod client / POD).
export const FRECVENTE = [
  { k: 'lunar', et: 'Lunar', luni: 1 },
  { k: 'bilunar', et: 'La 2 luni', luni: 2 },
  { k: 'trimestrial', et: 'Trimestrial', luni: 3 },
  { k: 'anual', et: 'Anual', luni: 12 },
  { k: 'la_cerere', et: 'La cerere (fără termen)', luni: 0 },
]
export const etFrecventa = (k) => FRECVENTE.find(f => f.k === k)?.et || 'Lunar'

const cheieNume = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9. ]/g, '').trim().split(/\s+/)[0] || ''
export const seMatchFurnizor = (a, b) => { const x = cheieNume(a), y = cheieNume(b); return !!x && x === y }
const dataF = (f) => String(f.dataEmitere || '').slice(0, 10)
const index = (iso) => { const [y, m] = String(iso).slice(0, 7).split('-').map(Number); return y * 12 + (m - 1) }
export const lunaCurenta = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
export const lunaMutata = (luna, delta) => { const i = index(luna) + delta; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}` }
export const numeLuna = (luna) => new Date(`${luna}-01T12:00:00`).toLocaleDateString('ro-RO', { month: 'long', year: 'numeric' })

// Facturile care aparțin unui loc de consum (cele fără loc atribuit se leagă prin cod client / POD, pe același furnizor)
export function facturiLoc(loc, facturi) {
  return facturi.filter(f => {
    if (!dataF(f) || !(Number(f.totalCuTva) > 0)) return false
    if (f.locConsumId) return f.locConsumId === loc.id
    if (!seMatchFurnizor(f.furnizor, loc.furnizor)) return false
    return (!!loc.codClient && f.codClient === loc.codClient) || (!!loc.pod && f.locConsum?.pod === loc.pod)
  }).sort((a, b) => dataF(a).localeCompare(dataF(b)))
}

const mediana = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }
// Sugestie din istoric: distanța obișnuită între facturi și ziua obișnuită de emitere (minimum 2 luni distincte)
export function sugereaza(fl) {
  const luni = [...new Set(fl.map(f => index(dataF(f))))].sort((a, b) => a - b)
  if (luni.length < 2) return null
  const dist = mediana(luni.slice(1).map((l, i) => l - luni[i]))
  return { frecventa: dist <= 1 ? 'lunar' : dist === 2 ? 'bilunar' : dist <= 6 ? 'trimestrial' : 'anual', zi: mediana(fl.map(f => Number(dataF(f).slice(8, 10)))), n: fl.length }
}
export const frecventaLoc = (loc, fl) => loc.frecventa || sugereaza(fl)?.frecventa || 'lunar'

// Starea locului într-o lună: Primită / Așteptată / Întârziată / nu se așteaptă
export function stareLuna(loc, fl, luna, azi = new Date()) {
  const fk = frecventaLoc(loc, fl)
  const luni = FRECVENTE.find(f => f.k === fk)?.luni || 0
  const primite = fl.filter(f => dataF(f).slice(0, 7) === luna)
  if (primite.length) return { stare: 'primita', facturi: primite, asteptata: true }
  if (loc.activ === false || !luni) return { stare: 'nu', facturi: [], asteptata: false }
  const ultima = [...fl].reverse().find(f => index(dataF(f)) < index(`${luna}-01`))
  const dueLunaAceasta = luni === 1 || !ultima || (index(`${luna}-01`) - index(dataF(ultima))) % luni === 0
  if (!dueLunaAceasta) return { stare: 'nu', facturi: [], asteptata: false }
  const cur = lunaCurenta(azi)
  if (luna < cur) return { stare: 'intarziata', facturi: [], asteptata: true }
  if (luna > cur) return { stare: 'asteptata', facturi: [], asteptata: true }
  const zi = loc.ziEmitere || sugereaza(fl)?.zi || 25
  return { stare: azi.getDate() > Math.min(zi + 7, 31) ? 'intarziata' : 'asteptata', facturi: [], asteptata: true }
}
