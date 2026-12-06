// Facturi așteptate care nu au sosit: pentru fiecare loc de consum activ cu cel puțin două facturi,
// ritmul de emitere = mediana intervalelor dintre ultimele facturi. Dacă ultima factură + ritm + 7 zile a trecut, factura lipsește.
const esteCorectie = (f) => f.tipFactura === 'regularizare' || f.tipFactura === 'storno'
const ziNr = (iso) => Math.round(new Date(`${iso}T12:00:00`).getTime() / 86400000)
const isoZi = (n) => new Date(n * 86400000 + 12 * 3600000).toISOString().slice(0, 10)
const mediana = (v) => { const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

export function facturiAsteptate(facturi, locuri, azi = new Date().toISOString().slice(0, 10), toleranta = 7) {
  const out = []
  for (const l of locuri) {
    if (l.activ === false) continue
    const zile = [...new Set(facturi.filter((f) => f.locConsumId === l.id && !esteCorectie(f) && f.dataEmitere).map((f) => ziNr(f.dataEmitere)))].sort((a, b) => a - b)
    if (zile.length < 2) continue
    const goluri = zile.slice(-6).map((z, i, a) => (i ? z - a[i - 1] : null)).filter((g) => g != null && g > 0)
    if (!goluri.length) continue
    const ritm = mediana(goluri)
    if (ritm < 20 || ritm > 100) continue          // doar facturi lunare sau la două luni
    const ultima = zile[zile.length - 1]
    const intarziere = ziNr(azi) - (ultima + Math.round(ritm)) - toleranta
    if (intarziere > 0) out.push({ loc: l, ultima: isoZi(ultima), asteptata: isoZi(ultima + Math.round(ritm)), zileIntarziere: intarziere + toleranta, ritm: Math.round(ritm) })
  }
  return out.sort((a, b) => b.zileIntarziere - a.zileIntarziere)
}
