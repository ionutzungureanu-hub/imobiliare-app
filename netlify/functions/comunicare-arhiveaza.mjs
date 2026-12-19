// „Salvează în arhivă”: copiază un atașament primit într-un mesaj în Storage-ul Arhivei de documente și întoarce linkul.
// Înregistrarea documentului (client / imobil / firmă / furnizor) o face aplicația cu drepturile persoanei (regulile Firestore).
// { idToken, mesajId, index, categorie: 'client'|'imobil'|'entitate'|'furnizor', entitateId }
import { randomUUID } from 'node:crypto'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { citesteFisier, salveazaInArhiva, tipFisier } from './lib/stocare-facturi.mjs'

const MAX = 12_000_000
const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const init = () => {
  if (getApps().length) return
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
  if (!projectId || !clientEmail || !key) throw new Error('config')
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey: key.replace(/\\n/g, '\n') }) })
}
const sigur = (n) => String(n || 'fisier').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-90)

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
  if (prof.data().rol !== 'admin' && !(cas.exists && (cas.data().acces || []).includes(caller.uid))) return json(403, { error: 'Nu ai drept pe această adresă.' })
  const a = (m.atasamente || [])[Number(p.index)]
  if (!a?.path) return json(404, { error: 'Atașamentul nu există.' })

  const categorie = String(p.categorie || '')
  if (!['client', 'imobil', 'entitate', 'furnizor'].includes(categorie)) return json(400, { error: 'Categorie invalidă.' })
  const eid = String(p.entitateId || '').replace(/[^\w-]/g, '')
  if (!eid) return json(400, { error: 'Alege entitatea.' })
  const dest = categorie === 'entitate' ? `documente/entitati/${eid}` : `documente/biblioteca/${categorie}`
  try {
    const { buf, tip } = await citesteFisier(a.bucket, a.path, MAX)
    const tipReal = tipFisier(a.nume, buf, a.tip || tip)
    const r = await salveazaInArhiva(`${dest}/${Date.now()}_${sigur(a.nume)}`, buf, tipReal, randomUUID)
    if (!r) return json(502, { error: 'Nu am putut salva fișierul.' })
    const ext = String(a.nume || '').split('.').pop().toLowerCase()
    const format = /pdf/.test(tipReal) ? 'pdf' : /^image\//.test(tipReal) ? 'image' : (ext || 'fisier')
    return json(200, { url: r.url, path: r.path, format, marime: buf.length })
  } catch (e) {
    console.error('comunicare-arhiveaza:', e.message)
    return json(e.cod === 'MARE' ? 413 : 502, { error: e.cod === 'MARE' ? 'Fișierul este prea mare pentru Arhivă (maxim 12 MB).' : 'Nu am putut citi atașamentul.' })
  }
}
