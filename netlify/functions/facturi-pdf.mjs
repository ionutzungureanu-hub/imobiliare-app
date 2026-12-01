// Întoarce un URL scurt (5 min) către PDF-ul original al unei facturi — doar pentru cei cu acces la imobilul facturii.
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { urlPdf } from './lib/stocare-facturi.mjs'

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const init = () => {
  if (getApps().length) return
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
  if (!projectId || !clientEmail || !key) throw new Error('config')
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey: key.replace(/\\n/g, '\n') }) })
}

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Metodă nepermisă.' })
  let p
  try { p = JSON.parse(event.body || '{}') } catch { return json(400, { error: 'Cerere invalidă.' }) }
  try { init() } catch { return json(500, { error: 'Lipsesc variabilele Firebase din Netlify.' }) }

  let caller
  try { caller = await getAuth().verifyIdToken(String(p.idToken || '')) }
  catch { return json(401, { error: 'Sesiune invalidă. Autentifică-te din nou.' }) }
  const db = getFirestore()
  const [prof, acc, fact] = await Promise.all([
    db.doc(`users/${caller.uid}`).get(),
    db.doc(`acces/${caller.uid}`).get(),
    db.doc(`facturi/${String(p.facturaId || '').replace(/\//g, '')}`).get(),
  ])
  if (!prof.exists || prof.data().activ === false) return json(403, { error: 'Cont inactiv.' })
  if (!fact.exists) return json(404, { error: 'Factura nu există.' })
  const f = fact.data()
  const admin = prof.data().rol === 'admin'
  const nivel = f.imobilId && acc.exists ? Number((acc.data().imobile || {})[f.imobilId]) || 0 : 0
  if (!admin && nivel < 1) return json(403, { error: 'Nu ai acces la această factură.' })
  if (!f.pdfPath) return json(404, { error: 'Pentru această factură nu s-a păstrat PDF-ul (importată înainte de această funcție).' })
  try { return json(200, { url: await urlPdf(f.pdfBucket, f.pdfPath) }) }
  catch (e) { console.error('facturi-pdf:', e.message); return json(502, { error: 'Nu am putut genera linkul către PDF.' }) }
}
