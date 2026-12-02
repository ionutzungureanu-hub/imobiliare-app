// Primește o factură PDF de la scriptul Gmail, o extrage cu Claude, o validează și o scrie în `facturi`.
// Funcție „background” Netlify: răspunde 202 imediat și rulează până la 15 minute (Claude poate dura >10 s).
// Variabile Netlify: FACTURI_SECRET, ANTHROPIC_API_KEY, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
import { timingSafeEqual } from 'node:crypto'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getFirestore, FieldValue, FieldPath } from 'firebase-admin/firestore'
import { salveazaPdf } from './lib/stocare-facturi.mjs'
import { extrageDinPdf, extrageDinText, normalizeaza, MODEL_IMPLICIT, MODEL_REINCERCARE } from './lib/facturi-extractie.mjs'

const MAX_B64 = 5_000_000

const egal = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''))
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y)
}
const init = () => {
  if (getApps().length) return
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
  if (!projectId || !clientEmail || !key) throw new Error('Lipsesc variabilele Firebase.')
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey: key.replace(/\\n/g, '\n') }) })
}
const curat = (o) => JSON.parse(JSON.stringify(o)) // elimină undefined (Admin SDK nu le acceptă)

// Leagă factura de un loc de consum cunoscut: cod loc consum → POD → cod client (doar dacă e unic pentru furnizor)
async function gasesteLoc(db, f) {
  const cod = f.locConsum?.cod, pod = f.locConsum?.pod
  for (const [camp, val] of [['codLocConsum', cod], ['pod', pod]]) {
    if (!val) continue
    const s = await db.collection('locuri_consum').where(camp, '==', String(val).trim()).limit(2).get()
    if (s.size >= 1) return { id: s.docs[0].id, ...s.docs[0].data() }
  }
  if (f.codClient) {
    const s = await db.collection('locuri_consum').where('codClient', '==', String(f.codClient).trim()).get()
    const pf = s.docs.filter((d) => String(d.data().furnizor || '').toLowerCase().split(' ')[0] === String(f.furnizor || '').toLowerCase().split(' ')[0])
    if (pf.length === 1) return { id: pf[0].id, ...pf[0].data() }
  }
  return null
}

// E-mail fără PDF (Digi, E.ON etc.): facturile se extrag din textul mesajului; intră „de verificat”
async function proceseazaText(db, p) {
  const meta = { gmailMessageId: p.gmailMessageId || null, contGmail: p.contGmail || null, sursa: 'email-text' }
  try {
    if (meta.gmailMessageId) {
      const ex = await db.collection('facturi').where('gmailMessageId', '==', meta.gmailMessageId).get()
      if (ex.docs.some((d) => String(d.data().atasament || '').startsWith('text:'))) return { statusCode: 200 }
    }
    const { model, facturi } = await extrageDinText({ apiKey: process.env.ANTHROPIC_API_KEY, text: p.text })
    for (let i = 0; i < facturi.length; i++) {
      const fact = normalizeaza(facturi[i], { ...meta, atasament: `text:${i}` })
      const loc = await gasesteLoc(db, fact)
      const { id, ...date } = fact
      const doc = curat({
        ...date, imobilId: loc?.imobilId || null, spatiuId: loc?.spatiuId || null, locConsumId: loc?.id || null, titular: loc?.titular || null,
        model, extrasLa: FieldValue.serverTimestamp(), stareConfirmare: 'neconfirmata', pdfBucket: null, pdfPath: null,
      })
      try { await db.collection('facturi').doc(id).create(doc) }
      catch (e) { if (!(e.code === 6 || /ALREADY_EXISTS/.test(e.message))) throw e } // există deja (ex. din PDF)
    }
    return { statusCode: 200 }
  } catch (e) {
    console.error('facturi-primeste(text):', e.message)
    try { await db.collection('facturi_erori').add(curat({ ...meta, atasament: 'text', eroare: String(e.message).slice(0, 500), la: FieldValue.serverTimestamp() })) } catch {}
    return { statusCode: 500 }
  }
}

export const handler = async (event) => {
  const h = event.headers || {}
  if (event.httpMethod !== 'POST' || !egal(h['x-rentis-secret'], process.env.FACTURI_SECRET)) return { statusCode: 401 }
  let p
  try { p = JSON.parse(event.body || '{}') } catch { return { statusCode: 400 } }
  let pdf = String(p.pdfBase64 || '')
  let db
  try { init(); db = getFirestore() } catch (e) { console.error(e.message); return { statusCode: 500 } }

  // PDF-ul vine fie direct (mic), fie dintr-o coadă temporară scrisă de facturi-coada
  let coadaRef = null, meta
  if (p.coadaId) {
    coadaRef = db.collection('facturi_coada').doc(String(p.coadaId))
    const c = await coadaRef.get()
    if (!c.exists) return { statusCode: 404 }
    const cd = c.data()
    const parti = await coadaRef.collection('parti').orderBy(FieldPath.documentId()).get()
    pdf = parti.docs.map((d) => d.data().d).join('')
    p.numeFisier = cd.numeFisier; p.gmailMessageId = cd.gmailMessageId; p.contGmail = cd.contGmail; p.contextEmail = cd.contextEmail
  }
  if (p.text && !pdf) return await proceseazaText(db, p)
  if (!pdf || pdf.length > MAX_B64) return { statusCode: 400 }
  meta = { gmailMessageId: p.gmailMessageId || null, atasament: p.numeFisier || null, contGmail: p.contGmail || null }
  const eroare = async (mesaj) => {
    console.error('facturi-primeste:', mesaj)
    try { await db.collection('facturi_erori').add(curat({ ...meta, eroare: String(mesaj).slice(0, 500), la: FieldValue.serverTimestamp() })) } catch {}
  }

  try {
    // Deja procesat? (același mesaj + același atașament) — evită costul unui apel Claude
    if (meta.gmailMessageId) {
      const ex = await db.collection('facturi').where('gmailMessageId', '==', meta.gmailMessageId).get()
      if (ex.docs.some((d) => d.data().atasament === meta.atasament)) return { statusCode: 200 }
    }
    const apiKey = process.env.ANTHROPIC_API_KEY
    let r = await extrageDinPdf({ apiKey, pdfBase64: pdf, contextEmail: p.contextEmail, model: MODEL_IMPLICIT })
    if (r.extras?.esteFacturaUtilitati === false) return { statusCode: 200 } // contract, ofertă, notificare etc.
    let fact = normalizeaza(r.extras, meta)
    if (fact.validare.stare !== 'OK') { // a doua părere, cu modelul mai precis
      try {
        const r2 = await extrageDinPdf({ apiKey, pdfBase64: pdf, contextEmail: p.contextEmail, model: MODEL_REINCERCARE })
        const f2 = normalizeaza(r2.extras, meta)
        if (f2.validare.stare === 'OK' || f2.validare.motive.length < fact.validare.motive.length) { fact = f2; r = r2 }
      } catch (e) { console.warn('reîncercare Sonnet eșuată:', e.message) }
    }
    const loc = await gasesteLoc(db, fact)
    const { id, ...date } = fact
    const stocat = await salveazaPdf(id, pdf) // PDF-ul original, pentru verificare și audit (null dacă stocarea eșuează)
    const doc = curat({
      ...date,
      imobilId: loc?.imobilId || null,
      spatiuId: loc?.spatiuId || null,
      locConsumId: loc?.id || null,
      titular: loc?.titular || null,
      model: r.model,
      extrasLa: FieldValue.serverTimestamp(),
      stareConfirmare: 'neconfirmata',
      pdfBucket: stocat?.bucket || null,
      pdfPath: stocat?.path || null,
    })
    try { await db.collection('facturi').doc(id).create(doc) }
    catch (e) { if (e.code === 6 || /ALREADY_EXISTS/.test(e.message)) return { statusCode: 200 }; throw e }
    return { statusCode: 200 }
  } catch (e) {
    await eroare(e.message)
    return { statusCode: 500 }
  } finally {
    if (coadaRef) { // șterge coada temporară
      try {
        const parti = await coadaRef.collection('parti').get()
        const b = db.batch(); parti.docs.forEach((d) => b.delete(d.ref)); b.delete(coadaRef); await b.commit()
      } catch {}
    }
  }
}
