// Pornește importul facturilor din Gmail pentru o perioadă. DOAR administrator (token Firebase).
// Creează un document de urmărire `facturi_rulari/{id}` și pornește funcția background.
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { randomUUID } from 'node:crypto'

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const init = () => {
  if (getApps().length) return
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
  if (!projectId || !clientEmail || !key) throw new Error('config')
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey: key.replace(/\\n/g, '\n') }) })
}
const ISO = /^\d{4}-\d{2}-\d{2}$/

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Metodă nepermisă.' })
  let p
  try { p = JSON.parse(event.body || '{}') } catch { return json(400, { error: 'Cerere invalidă.' }) }
  try { init() } catch { return json(500, { error: 'Lipsesc variabilele Firebase din Netlify.' }) }
  if (!process.env.APPS_SCRIPT_URL) return json(500, { error: 'Lipsește APPS_SCRIPT_URL din Netlify (adresa Web App-ului Apps Script).' })
  if (!process.env.FACTURI_SECRET) return json(500, { error: 'Lipsește FACTURI_SECRET din Netlify.' })

  let caller
  try { caller = await getAuth().verifyIdToken(String(p.idToken || '')) }
  catch { return json(401, { error: 'Sesiune invalidă. Autentifică-te din nou.' }) }
  const db = getFirestore()
  const prof = await db.doc(`users/${caller.uid}`).get()
  if (!prof.exists || prof.data().rol !== 'admin' || prof.data().activ === false) return json(403, { error: 'Doar administratorul.' })

  const { de, pana } = p
  if (!ISO.test(de || '') || !ISO.test(pana || '') || de > pana) return json(400, { error: 'Perioadă invalidă.' })
  const zile = (Date.parse(pana) - Date.parse(de)) / 86400000
  if (zile > 400) return json(400, { error: 'Perioada maximă este de ~13 luni.' })

  // o singură rulare în același timp (evită dubla procesare)
  const active = await db.collection('facturi_rulari').where('stare', '==', 'in_curs').get()
  const proaspete = active.docs.filter((d) => Date.now() - (d.data().pornitaMs || 0) < 20 * 60 * 1000)
  if (proaspete.length) return json(409, { error: 'O rulare e deja în curs. Așteaptă să se termine.', id: proaspete[0].id })

  const id = randomUUID()
  await db.collection('facturi_rulari').doc(id).set({
    stare: 'in_curs', de, pana, pornitaMs: Date.now(), pornitaLa: FieldValue.serverTimestamp(),
    pornitaDe: caller.email || caller.uid, trimise: 0, sarite: 0, erori: 0, transe: 0,
  })
  const baza = process.env.URL || process.env.DEPLOY_URL
  try {
    const r = await fetch(`${baza}/.netlify/functions/facturi-ruleaza-background`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-rentis-secret': process.env.FACTURI_SECRET },
      body: JSON.stringify({ id, de, pana }),
    })
    if (r.status !== 202 && r.status !== 200) throw new Error('HTTP ' + r.status)
  } catch (e) {
    await db.collection('facturi_rulari').doc(id).update({ stare: 'eroare', mesaj: 'Pornirea a eșuat: ' + e.message })
    return json(502, { error: 'Nu am putut porni importul: ' + e.message })
  }
  return json(202, { id })
}
