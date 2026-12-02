import { PDFDocument, StandardFonts } from 'pdf-lib'
import { writeFileSync } from 'node:fs'
import { construiestePdf } from '../netlify/functions/lib/fisa-pdf.mjs'

const mic = async (t, pagini = 1) => { const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica); for (let i = 0; i < pagini; i++) d.addPage([300, 200]).drawText(`${t} p${i + 1}`, { x: 20, y: 100, size: 14, font: f }); return d.save() }
const { bytes, avertismente } = await construiestePdf({
  titlu: 'Utilități – Apartament Cluj (Thasos)', subtitlu: 'noiembrie 2026 · Ionescu, Popescu',
  randuri: [
    { denumire: 'Energie electrică', furnizor: 'Hidroelectrica', perioada: '01.10 – 31.10.2026', consum: 183.5, unitate: 'kWh', suma: 210.4 },
    { denumire: 'Gaz natural', furnizor: 'PPC Energie S.A.', perioada: '22.09 – 21.10.2026', consum: 132.73, unitate: 'kWh', suma: 340 },
    { denumire: 'Internet', furnizor: 'Digi', suma: 45 },
    { denumire: 'Apă (administrator bloc)', suma: 98.5 },
  ],
  total: 693.9, termen: '2026-12-10', observatii: 'Plata în contul: RO00 XXXX 0000 0000 0000 0000\nMulțumesc! Șțăâî ȘȚĂÂÎ',
}, [await mic('Factura 1'), await mic('Factura 2', 2), new Uint8Array([1, 2, 3])])
const d = await PDFDocument.load(bytes)
console.log('pagini:', d.getPageCount(), '| avertismente:', JSON.stringify(avertismente))
if (d.getPageCount() !== 4) { console.error('FAIL: așteptam 4 pagini'); process.exit(1) }
if (avertismente.length !== 1) { console.error('FAIL: așteptam 1 avertisment'); process.exit(1) }
writeFileSync(process.argv[2] || '/tmp/fisa-test.pdf', bytes)
console.log('OK')
