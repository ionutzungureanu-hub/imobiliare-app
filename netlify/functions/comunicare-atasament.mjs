// URL scurt (5 min) către un atașament dintr-un mesaj Comunicare — doar pentru administrator sau persoanele cu drept pe adresa respectivă.
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'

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
  const msg = await db.doc(`mesaje_email/${String(p.mesajId || '').replace(/\//g, '')}`).get()
  if (!msg.exists) return json(404, { error: 'Mesajul nu există.' })
  const m = msg.data()
  const [prof, cas] = await Promise.all([db.doc(`users/${caller.uid}`).get(), db.doc(`casute/${m.casutaId}`).get()])
  if (!prof.exists || prof.data().activ === false) return json(403, { error: 'Cont inactiv.' })
  const admin = prof.data().rol === 'admin'
  if (!admin && !(cas.exists && (cas.data().acces || []).includes(caller.uid))) return json(403, { error: 'Nu ai drept pe această adresă.' })
  const a = (m.atasamente || [])[Number(p.index)]
  if (!a?.path) return json(404, { error: 'Atașamentul nu există.' })
  try {
    const [url] = await getStorage().bucket(a.bucket).file(a.path).getSignedUrl({ action: 'read', expires: Date.now() + 5 * 60 * 1000, responseDisposition: `attachment; filename="${String(a.nume || 'fisier').replace(/[^\w.\- ]+/g, '_')}"` })
    return json(200, { url })
  } catch (e) { console.error('comunicare-atasament:', e.message); return json(502, { error: 'Nu am putut genera linkul către fișier.' }) }
}
