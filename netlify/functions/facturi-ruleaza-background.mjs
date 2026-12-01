// Rulează importul în tranșe: cheamă Web App-ul Apps Script până când nu mai sunt facturi de trimis.
// Apps Script trimite fiecare PDF la `facturi-coada`, care pornește procesarea Claude.
import { timingSafeEqual } from 'node:crypto'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'

const egal = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''))
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y)
}
const init = () => {
  if (getApps().length) return
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey: String(key || '').replace(/\\n/g, '\n') }) })
}
const MAX_TRANSE = 20

export const handler = async (event) => {
  if (event.httpMethod !== 'POST' || !egal((event.headers || {})['x-rentis-secret'], process.env.FACTURI_SECRET)) return { statusCode: 401 }
  let p
  try { p = JSON.parse(event.body || '{}') } catch { return { statusCode: 400 } }
  init()
  const ref = getFirestore().collection('facturi_rulari').doc(String(p.id || ''))
  const total = { trimise: 0, sarite: 0, erori: 0, transe: 0 }
  try {
    for (let i = 0; i < MAX_TRANSE; i++) {
      const r = await fetch(process.env.APPS_SCRIPT_URL, {
        method: 'POST',
        headers: { 'content-type': 'text/plain;charset=utf-8' }, // fără preflight; Apps Script citește corpul brut
        body: JSON.stringify({ secret: process.env.FACTURI_SECRET, de: p.de, pana: p.pana, limita: 15 }),
        redirect: 'follow',
      })
      const text = await r.text()
      let d
      try { d = JSON.parse(text) } catch { throw new Error('Răspuns neașteptat de la Apps Script (verifică publicarea Web App: acces „Oricine").') }
      if (!d.ok) throw new Error(d.eroare === 'neautorizat' ? 'Apps Script a respins secretul (RENTIS_SECRET ≠ FACTURI_SECRET).' : d.eroare || 'Eroare Apps Script')
      total.trimise += d.trimise || 0
      total.sarite = Math.max(total.sarite, d.sarite || 0)
      total.erori += d.erori || 0
      total.transe = i + 1
      await ref.update({ ...total })
      if (!d.ramase) break
    }
    await ref.update({ stare: 'terminat', terminatLa: FieldValue.serverTimestamp() })
  } catch (e) {
    console.error('facturi-ruleaza:', e.message)
    await ref.update({ stare: 'eroare', mesaj: String(e.message).slice(0, 400), terminatLa: FieldValue.serverTimestamp() }).catch(() => {})
  }
  return { statusCode: 200 }
}
