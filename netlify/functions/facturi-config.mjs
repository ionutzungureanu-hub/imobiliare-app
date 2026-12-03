// Setările importului de facturi (expeditori, redirecționări, subiecte ignorate), citite de scriptul Gmail.
// Se editează din Rentis (Facturi utilități → Setări import). Autentificare: header x-rentis-secret.
import { timingSafeEqual } from 'node:crypto'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

const IMPLICIT = {
  expeditori: ['ppcgroup.com', 'ppcenergy.ro', 'engie.ro', 'novapg.ro', 'hidroelectrica.ro', 'premierenergy.ro', 'digi.ro', 'eon-romania.ro', 'eon.ro', 'myline-eon.ro'],
  redirectionari: [],
  subiecteIgnorate: ['Plati inregistrate', 'Actualizare conditii', 'Bilanțul', 'Bright Friday', 'Contractul tau', 'Transmitere documente contractuale'],
  zileIstoric: 40,
}
const egal = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''))
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y)
}
const lista = (v, implicit) => (Array.isArray(v) ? v.map((s) => String(s).trim()).filter(Boolean).slice(0, 200) : implicit)

export const handler = async (event) => {
  if (event.httpMethod !== 'GET' || !egal((event.headers || {})['x-rentis-secret'], process.env.FACTURI_SECRET)) return { statusCode: 401 }
  let d = {}
  try {
    if (!getApps().length) {
      const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
      initializeApp({ credential: cert({ projectId, clientEmail, privateKey: String(key || '').replace(/\\n/g, '\n') }) })
    }
    const s = await getFirestore().doc('config/facturi_email').get()
    d = s.exists ? s.data() : {}
  } catch (e) { console.error('facturi-config:', e.message) } // la eroare se folosesc valorile implicite
  // Domeniile furnizorilor din Rentis (pagina Furnizori) se adaugă la lista de expeditori
  let dinFurnizori = []
  try {
    const f = await getFirestore().collection('furnizori').get()
    dinFurnizori = f.docs.filter((x) => x.data().activ !== false).flatMap((x) => (Array.isArray(x.data().domenii) ? x.data().domenii : []))
  } catch (e) { console.error('facturi-config furnizori:', e.message) }
  const zile = Number(d.zileIstoric)
  const cfg = {
    expeditori: [...new Set([...lista(d.expeditori, IMPLICIT.expeditori), ...lista(dinFurnizori, [])])],
    redirectionari: lista(d.redirectionari, IMPLICIT.redirectionari),
    subiecteIgnorate: lista(d.subiecteIgnorate, IMPLICIT.subiecteIgnorate),
    zileIstoric: zile >= 1 && zile <= 400 ? Math.round(zile) : IMPLICIT.zileIstoric,
  }
  return { statusCode: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify(cfg) }
}
