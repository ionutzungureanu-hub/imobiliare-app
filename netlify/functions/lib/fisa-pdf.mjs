// Construiește PDF-ul unic al „Fișei lunii”: pagina 1 = calculul, apoi copiile facturilor (PDF-urile originale).
import { PDFDocument, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { FONT_NORMAL, FONT_BOLD } from './fonturi-pdf.mjs'

const A4 = [595.28, 841.89]
const M = 48
const lei = (v) => (Number(v) || 0).toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const nr = (v) => (v === null || v === undefined || v === '' || isNaN(v) ? '' : Number(v).toLocaleString('ro-RO', { maximumFractionDigits: 2 }))
const zi = (iso) => (iso ? String(iso).split('-').reverse().join('.') : '')

// fisa = { titlu, subtitlu, randuri:[{ denumire, furnizor, perioada, consum, unitate, suma }], total, termen, observatii }
// pdfuri = lista de Uint8Array (copiile facturilor, în ordine). Întoarce { bytes, avertismente }
export async function construiestePdf(fisa, pdfuri = []) {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const f = await doc.embedFont(Buffer.from(FONT_NORMAL, 'base64'), { subset: true })
  const fb = await doc.embedFont(Buffer.from(FONT_BOLD, 'base64'), { subset: true })
  const avertismente = []

  const page = doc.addPage(A4)
  const w = A4[0]
  let y = A4[1] - M
  const text = (t, x, size, font = f, color = rgb(0.12, 0.14, 0.2)) => page.drawText(String(t ?? ''), { x, y, size, font, color })
  const dreapta = (t, xDr, size, font = f) => { const s = String(t ?? ''); page.drawText(s, { x: xDr - font.widthOfTextAtSize(s, size), y, size, font, color: rgb(0.12, 0.14, 0.2) }) }
  const taie = (t, max, size, font = f) => { let s = String(t ?? ''); while (s.length > 1 && font.widthOfTextAtSize(s, size) > max) s = s.slice(0, -1); return s }

  text(fisa.titlu || 'Utilități', M, 20, fb); y -= 22
  if (fisa.subtitlu) { text(fisa.subtitlu, M, 11, f, rgb(0.4, 0.42, 0.5)); y -= 8 }
  y -= 14
  page.drawLine({ start: { x: M, y }, end: { x: w - M, y }, thickness: 1, color: rgb(0.8, 0.8, 0.82) }); y -= 20

  const cServiciu = M, cPerioada = 235, cConsum = 385, cSuma = w - M
  text('Serviciu', cServiciu, 9.5, fb); text('Perioadă', cPerioada, 9.5, fb); text('Consum', cConsum, 9.5, fb); dreapta('Sumă (lei)', cSuma, 9.5, fb)
  y -= 6; page.drawLine({ start: { x: M, y }, end: { x: w - M, y }, thickness: 0.5, color: rgb(0.8, 0.8, 0.82) }); y -= 16

  for (const r of fisa.randuri || []) {
    text(taie(r.denumire, 175, 10.5), cServiciu, 10.5)
    if (r.furnizor) { y -= 11; text(taie(r.furnizor, 175, 8.5), cServiciu, 8.5, f, rgb(0.45, 0.47, 0.55)); y += 11 }
    text(taie(r.perioada || '', 140, 9.5), cPerioada, 9.5)
    text(r.consum != null && r.consum !== '' ? `${nr(r.consum)} ${r.unitate || ''}` : '', cConsum, 9.5)
    dreapta(r.suma != null && r.suma !== '' ? lei(r.suma) : '—', cSuma, 10.5)
    y -= r.furnizor ? 30 : 22
  }
  page.drawLine({ start: { x: M, y: y + 8 }, end: { x: w - M, y: y + 8 }, thickness: 1, color: rgb(0.8, 0.8, 0.82) }); y -= 14
  text('TOTAL DE PLATĂ', cServiciu, 13, fb); dreapta(`${lei(fisa.total)} lei`, cSuma, 13, fb); y -= 24
  if (fisa.termen) { text(`Termen de plată: ${zi(fisa.termen)}`, M, 10.5); y -= 18 }
  if (fisa.observatii) {
    for (const linie of String(fisa.observatii).split('\n').slice(0, 6)) { text(taie(linie, w - 2 * M, 9.5), M, 9.5, f, rgb(0.35, 0.37, 0.45)); y -= 14 }
  }
  y -= 6
  text(`Copiile facturilor sunt atașate în paginile următoare.`, M, 9, f, rgb(0.5, 0.52, 0.6))

  let i = 0
  for (const bytes of pdfuri) {
    i++
    try {
      const sursa = await PDFDocument.load(bytes, { ignoreEncryption: true })
      const pagini = await doc.copyPages(sursa, sursa.getPageIndices())
      pagini.forEach((p) => doc.addPage(p))
    } catch (e) { avertismente.push(`Factura ${i}: PDF-ul nu a putut fi atașat (${e.message})`) }
  }
  return { bytes: await doc.save(), avertismente }
}
