// Import de extras de cont: CSV (orice bancă, cu coloane recunoscute automat sau alese de utilizator) și MT940.
// Potrivește tranzacțiile cu facturile de plătit (ieșiri) și cu chiriile emise neîncasate (intrări).

const faraDiacritice = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const norm = (s) => faraDiacritice(s).replace(/\s+/g, ' ').trim()

// ── citire fișier (UTF-8, cu rezervă Windows-1250 pentru diacritice vechi) ──
export const citesteText = async (file) => {
  const buf = await file.arrayBuffer()
  let t = new TextDecoder('utf-8').decode(buf)
  if (t.includes('�')) { try { t = new TextDecoder('windows-1250').decode(buf) } catch { /* rămâne utf-8 */ } }
  return t.replace(/^﻿/, '')
}

// ── CSV ──
export const parseCsv = (text) => {
  const prima = text.split(/\r?\n/).find(l => l.trim()) || ''
  const delim = [';', '\t', ','].map(d => [d, prima.split(d).length]).sort((a, b) => b[1] - a[1])[0][0]
  const rows = []; let r = [], c = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++ } else q = false } else c += ch }
    else if (ch === '"') q = true
    else if (ch === delim) { r.push(c); c = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; r.push(c); c = ''; if (r.some(x => x.trim())) rows.push(r); r = [] }
    else c += ch
  }
  r.push(c); if (r.some(x => x.trim())) rows.push(r)
  return rows
}

const ROLURI = {
  data: /^(data|date|booking|value date|data (tranzactiei|operarii|procesarii|contabila|valutei|efectuarii))/,
  contraparte: /(beneficiar|platitor|partener|counterparty|contraparte|ordonator|nume)/,
  suma: /^(suma|amount|valoare|total)/,
  debit: /^(debit|retras|retrageri|plati$|plati |iesiri|cheltuieli|suma debit)/,
  credit: /^(credit|depus|depuneri|incasari|intrari|venituri|suma credit)/,
  descriere: /(descriere|detalii|details|explicatii|description|referinta|motiv|mesaj|nota)/,
  iban: /iban/,
}
export const ROLURI_ETICHETE = { data: 'Data', suma: 'Sumă (cu semn)', debit: 'Debit (ieșiri)', credit: 'Credit (intrări)', descriere: 'Descriere / detalii', contraparte: 'Contraparte', iban: 'IBAN contraparte' }

// găsește rândul de antet și propune o mapare coloană → rol
export const detecteazaAntet = (rows) => {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const map = {}
    rows[i].forEach((h, j) => {
      const n = norm(h)
      for (const [rol, re] of Object.entries(ROLURI)) if (map[rol] === undefined && re.test(n)) { map[rol] = j; break }
    })
    if (map.data !== undefined && (map.suma !== undefined || map.debit !== undefined || map.credit !== undefined)) return { rand: i, map }
  }
  return { rand: 0, map: {} }
}

export const numar = (v) => {
  let s = String(v ?? '').replace(/[^\d,.\-+()]/g, '')
  if (!s) return null
  let neg = false
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1) }
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1) }
  s = s.replace(/^\+/, '')
  const vir = s.lastIndexOf(','), pct = s.lastIndexOf('.')
  if (vir >= 0 && pct >= 0) s = vir > pct ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (vir >= 0) s = /,\d{1,2}$/.test(s) ? s.replace(/,/g, '.') : s.replace(/,/g, '')
  else if (pct >= 0 && !/\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '')
  const n = parseFloat(s)
  return Number.isFinite(n) ? (neg ? -n : n) : null
}

export const dataIso = (v) => {
  const s = String(v || '').trim()
  let m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{2,4})/)
  if (m) { const a = m[3].length === 2 ? '20' + m[3] : m[3]; return `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` }
  return ''
}

export const tranzactiiDinCsv = (rows, rand, map) => {
  const out = []
  for (const r of rows.slice(rand + 1)) {
    const data = dataIso(r[map.data])
    if (!data) continue
    let suma = map.suma !== undefined ? numar(r[map.suma]) : null
    if (!suma) {
      const d = map.debit !== undefined ? numar(r[map.debit]) : null
      const c = map.credit !== undefined ? numar(r[map.credit]) : null
      if (c) suma = Math.abs(c); else if (d) suma = -Math.abs(d)
    }
    if (!suma) continue
    out.push({
      data, suma: Math.round(suma * 100) / 100,
      descriere: map.descriere !== undefined ? String(r[map.descriere] || '').trim() : '',
      contraparte: map.contraparte !== undefined ? String(r[map.contraparte] || '').trim() : '',
      iban: map.iban !== undefined ? String(r[map.iban] || '').trim() : '',
    })
  }
  return out
}

// ── MT940 ──
export const arataCaMt940 = (t) => /^:20:/m.test(t) && /^:61:/m.test(t)
export const tranzactiiDinMt940 = (text) => {
  const out = []; const linii = text.split(/\r?\n/)
  for (let i = 0; i < linii.length; i++) {
    const m = linii[i].match(/^:61:(\d{2})(\d{2})(\d{2})(?:\d{4})?(R?[CD])[A-Z]?([\d,]+)/)
    if (!m) continue
    let det = ''
    for (let j = i + 1; j < linii.length && !/^:61:/.test(linii[j]) && !/^:6[2-9]/.test(linii[j]); j++) {
      if (/^:86:/.test(linii[j])) { det = linii[j].slice(4); for (let k = j + 1; k < linii.length && !/^:/.test(linii[k]); k++) det += ' ' + linii[k]; break }
    }
    const val = parseFloat(m[5].replace(',', '.'))
    out.push({ data: `20${m[1]}-${m[2]}-${m[3]}`, suma: Math.round((m[4].endsWith('D') ? -val : val) * 100) / 100, descriere: det.replace(/\?\d{2}/g, ' ').replace(/\s+/g, ' ').trim(), contraparte: '', iban: '' })
  }
  return out
}

// ── potrivire cu facturile ──
const GENERICE = new Set(['srl', 'sa', 'sc', 'romania', 'rom', 'energy', 'group', 'the', 'and', 'servicii', 'furnizare'])
const jetoane = (s) => norm(s).split(/[^a-z0-9]+/).filter(x => x.length >= 3 && !GENERICE.has(x))
const contineNr = (hay, nr) => { const n = norm(nr); return n.length >= 3 && hay.includes(n) }

// candidați: [{ id, suma, nr, nume, extra, tip }]; întoarce lista sortată după scor (doar sumă egală)
export const candidatiPentru = (tx, facturi) => {
  const hay = norm(`${tx.descriere} ${tx.contraparte}`)
  const lista = []
  for (const f of facturi) {
    if (Math.abs(Math.abs(tx.suma) - f.suma) > 0.01) continue
    let scor = 0
    if (f.nr && contineNr(hay, f.nr)) scor += 3
    if (f.cod && contineNr(hay, f.cod)) scor += 2
    if (jetoane(f.nume).some(j => hay.includes(j))) scor += 2
    lista.push({ ...f, scor })
  }
  return lista.sort((a, b) => b.scor - a.scor)
}

// „sigur” = un singur candidat cu indicii în text sau un câștigător clar
export const alegeImplicit = (cand) => {
  if (!cand.length) return null
  const [a, b] = cand
  if (a.scor >= 2 && (!b || a.scor > b.scor)) return a.id
  return null
}
