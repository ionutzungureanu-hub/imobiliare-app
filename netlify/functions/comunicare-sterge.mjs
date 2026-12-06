// Ștergere DEFINITIVĂ din Coșul Comunicare (doar administrator): documentul mesajului + atașamentele din Storage.
// { idToken, ids: [...] }  sau  { idToken, actiune: 'goleste' | 'expirate', casutaId } (expirate = în coș de peste 30 de zile)
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'

const ZILE_COS = 30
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
  const prof = await db.doc(`users/${caller.uid}`).get()
  if (!prof.exists || prof.data().activ === false || prof.data().rol !== 'admin') return json(403, { error: 'Doar administratorul poate șterge definitiv.' })

  let docs = []
  if (Array.isArray(p.ids) && p.ids.length) {
    const ids = [...new Set(p.ids.map((i) => String(i).replace(/\//g, '')))].slice(0, 200)
    docs = (await Promise.all(ids.map((i) => db.doc(`mesaje_email/${i}`).get()))).filter((d) => d.exists)
  } else if (p.actiune === 'goleste' || p.actiune === 'expirate') {
    const casutaId = String(p.casutaId || '').replace(/\//g, '')
    if (!casutaId) return json(400, { error: 'Adresă lipsă.' })
    const lim = Date.now() - ZILE_COS * 86400000
    docs = (await db.collection('mesaje_email').where('casutaId', '==', casutaId).get()).docs
      .filter((d) => d.data().sters === true && (p.actiune === 'goleste' || (d.data().stersLa?.toMillis?.() || 0) < lim))
  } else return json(400, { error: 'Cerere invalidă.' })
  // Se șterg doar mesajele deja puse în coș
  docs = docs.filter((d) => d.data().sters === true)

  let sterse = 0
  for (const d of docs) {
    for (const a of d.data().atasamente || []) {
      if (!a?.path) continue
      try { await getStorage().bucket(a.bucket).file(a.path).delete({ ignoreNotFound: true }) } catch (e) { console.error('comunicare-sterge (fisier):', e.message) }
    }
    await d.ref.delete(); sterse++
  }
  return json(200, { ok: true, sterse })
}
