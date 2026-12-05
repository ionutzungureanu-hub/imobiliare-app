// Creează (sau întoarce) linkuri publice, greu de ghicit, către facturile unei Fișe a lunii — pentru cartonașul trimis chiriașilor.
// Cere nivel 2 pe imobil (sau administrator). Linkul se deschide fără cont; PDF-ul rămâne în Storage, protejat de reguli.
import { randomBytes } from 'node:crypto'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const init = () => {
  if (getApps().length) return
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
  if (!projectId || !clientEmail || !key) throw new Error('config')
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey: key.replace(/\\n/g, '\n') }) })
}
const ZILE_VALABILITATE = 180

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Metodă nepermisă.' })
  let p
  try { p = JSON.parse(event.body || '{}') } catch { return json(400, { error: 'Cerere invalidă.' }) }
  try { init() } catch { return json(500, { error: 'Lipsesc variabilele Firebase din Netlify.' }) }

  let caller
  try { caller = await getAuth().verifyIdToken(String(p.idToken || '')) }
  catch { return json(401, { error: 'Sesiune invalidă. Autentifică-te din nou.' }) }
  const db = getFirestore()
  const fisaId = String(p.fisaId || '').replace(/\//g, '')
  const [prof, acc, fisaSnap] = await Promise.all([db.doc(`users/${caller.uid}`).get(), db.doc(`acces/${caller.uid}`).get(), db.doc(`fise_luna/${fisaId}`).get()])
  if (!prof.exists || prof.data().activ === false) return json(403, { error: 'Cont inactiv.' })
  if (!fisaSnap.exists) return json(404, { error: 'Fișa nu e salvată. Salveaz-o și încearcă din nou.' })
  const fisa = fisaSnap.data()
  const admin = prof.data().rol === 'admin'
  const nivel = acc.exists ? Number((acc.data().imobile || {})[fisa.imobilId]) || 0 : 0
  if (!admin && nivel < 2) return json(403, { error: 'Nu ai drept de operare pe acest imobil.' })

  const baza = (process.env.URL || `https://${event.headers?.host || ''}`).replace(/\/$/, '')
  const linkuri = {}
  const fara = []
  try {
    for (const r of fisa.randuri || []) {
      let cheie = null, bucket = null, path = null
      if (r.tip === 'factura' && r.facturaId) {
        const id = String(r.facturaId).replace(/\//g, '')
        const f = await db.doc(`facturi/${id}`).get()
        if (f.exists && f.data().imobilId === fisa.imobilId && f.data().pdfPath) { cheie = `factura:${id}`; bucket = f.data().pdfBucket; path = f.data().pdfPath }
      } else if (r.pdfPath && r.pdfBucket && String(r.pdfPath).startsWith(`fise_pdf/${fisaId}/`)) {
        cheie = `fisa:${fisaId}:${String(r.id).replace(/[^a-zA-Z0-9_-]/g, '')}`; bucket = r.pdfBucket; path = r.pdfPath
      }
      if (!cheie) { fara.push(r.denumire); continue }
      const exista = await db.collection('linkuri_factura').where('cheie', '==', cheie).limit(1).get()
      let token
      if (!exista.empty) {
        token = exista.docs[0].id
        await exista.docs[0].ref.update({ expira: new Date(Date.now() + ZILE_VALABILITATE * 86400000).toISOString(), bucket, path })
      } else {
        token = randomBytes(24).toString('hex')
        await db.doc(`linkuri_factura/${token}`).set({
          cheie, bucket, path, imobilId: fisa.imobilId, fisaId, creatDe: caller.email || caller.uid,
          creat: new Date().toISOString(), expira: new Date(Date.now() + ZILE_VALABILITATE * 86400000).toISOString(),
        })
      }
      linkuri[r.id] = `${baza}/.netlify/functions/factura-publica?t=${token}`
    }
    return json(200, { linkuri, fara })
  } catch (e) { console.error('factura-link:', e.message); return json(500, { error: 'Nu am putut crea linkurile.' }) }
}
