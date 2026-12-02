// Primește PDF-ul (până la ~4,7 MB base64) de la scriptul Gmail, îl pune într-o coadă temporară în Firestore
// și pornește procesarea în fundal cu o cerere mică (funcțiile background acceptă doar ~256 KB).
// Variabile Netlify: FACTURI_SECRET, FIREBASE_*; URL este setat automat de Netlify.
import { timingSafeEqual, randomUUID } from 'node:crypto'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'

const MAX_B64 = 5_000_000
const PARTE = 800_000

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
const json = (statusCode, o) => ({ statusCode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) })

export const handler = async (event) => {
  const h = event.headers || {}
  if (event.httpMethod !== 'POST' || !egal(h['x-rentis-secret'], process.env.FACTURI_SECRET)) return json(401, { error: 'neautorizat' })
  let p
  try { p = JSON.parse(event.body || '{}') } catch { return json(400, { error: 'JSON invalid' }) }
  const pdf = String(p.pdfBase64 || '')
  const text = String(p.text || '')
  if (!pdf && text) { // e-mail fără PDF: textul e mic, merge direct la procesare (fără coadă)
    try {
      const baza = process.env.URL || process.env.DEPLOY_URL
      if (!baza) throw new Error('Lipsește URL-ul site-ului în mediul Netlify.')
      const r = await fetch(`${baza}/.netlify/functions/facturi-primeste-background`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-rentis-secret': process.env.FACTURI_SECRET },
        body: JSON.stringify({ text: text.slice(0, 20000), gmailMessageId: p.gmailMessageId || null, contGmail: p.contGmail || null, subiect: String(p.subiect || '').slice(0, 300) }),
      })
      if (r.status !== 202 && r.status !== 200) throw new Error('Pornirea procesării a eșuat: HTTP ' + r.status)
      return json(202, { ok: true })
    } catch (e) { console.error('facturi-coada(text):', e.message); return json(500, { error: e.message }) }
  }
  if (!pdf || pdf.length > MAX_B64) return json(400, { error: 'PDF lipsă sau prea mare' })

  try {
    init()
    const db = getFirestore()
    const id = randomUUID()
    const ref = db.collection('facturi_coada').doc(id)
    const nr = Math.ceil(pdf.length / PARTE)
    const batch = db.batch()
    for (let i = 0; i < nr; i++) batch.set(ref.collection('parti').doc(String(i).padStart(3, '0')), { d: pdf.slice(i * PARTE, (i + 1) * PARTE) })
    batch.set(ref, {
      nrParti: nr,
      numeFisier: p.numeFisier || null,
      gmailMessageId: p.gmailMessageId || null,
      contGmail: p.contGmail || null,
      contextEmail: String(p.contextEmail || '').slice(0, 2000),
      la: FieldValue.serverTimestamp(),
    })
    await batch.commit()

    const baza = process.env.URL || process.env.DEPLOY_URL
    if (!baza) throw new Error('Lipsește URL-ul site-ului în mediul Netlify.')
    const r = await fetch(`${baza}/.netlify/functions/facturi-primeste-background`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-rentis-secret': process.env.FACTURI_SECRET },
      body: JSON.stringify({ coadaId: id }),
    })
    if (r.status !== 202 && r.status !== 200) throw new Error('Pornirea procesării a eșuat: HTTP ' + r.status)
    return json(202, { ok: true, coadaId: id })
  } catch (e) {
    console.error('facturi-coada:', e.message)
    return json(500, { error: e.message })
  }
}
