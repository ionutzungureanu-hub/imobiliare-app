// Trimite un mesaj din Comunicare, de pe una din adresele (casute) la care persoana are drept, prin Resend.
// Salvează mesajul trimis în `mesaje_email` (aceeași listă cu cele primite).
// Variabile Netlify: RESEND_API_KEY, FIREBASE_*. Cont activ + drept pe adresă verificate aici (nu doar în interfață).
import { createHash, randomUUID } from 'node:crypto'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore'
import { salveazaFisier, dinUrlFirebase, citesteFisier } from './lib/stocare-facturi.mjs'
import { semnaturaHtml, semnaturaText, logoDinDataUrl, SEMN_CID } from './lib/semnatura.mjs'

const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/
const MAX_B64_TOTAL = 4_300_000
const LIMITA_ZI = Number(process.env.EMAIL_LIMITA_ZI) || 150
const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const init = () => {
  if (getApps().length) return
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
  if (!projectId || !clientEmail || !key) throw new Error('config')
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey: key.replace(/\\n/g, '\n') }) })
}
const curata = (s) => String(s || '').replace(/[\r\n<>"]/g, ' ').trim()
const adrese = (v, max) => [...new Set((Array.isArray(v) ? v : []).map((a) => curata(a).toLowerCase()).filter((a) => EMAIL_RE.test(a)))].slice(0, max)
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const html = (t, semn = '') => `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#2A2A30">${esc(t).replace(/\n/g, '<br>')}${semn}</div>`
const normSubiect = (s) => String(s || '').replace(/^\s*((re|fw|fwd|răspuns|raspuns)\s*:\s*)+/i, '').trim().toLowerCase().slice(0, 200)
const MAX_RAW_DOC = 3_200_000
// Drepturile persoanei asupra unui document din Arhivă (aceleași reguli ca în Firestore): admin · firmă emitentă (acces[]) · furnizor (orice cont cu acces) · imobil (nivel ≥ 1)
async function poateCitiDoc(db, uid, admin, d) {
  if (admin) return true
  if (d.entityType === 'entitate') { const e = await db.doc(`entitati_emitente/${String(d.entityId).replace(/\//g, '')}`).get(); return e.exists && (e.data().acces || []).includes(uid) }
  const a = await db.doc(`acces/${uid}`).get()
  if (!a.exists) return false
  if (d.entityType === 'furnizor') return true
  return !!d.imobilId && Number((a.data().imobile || {})[d.imobilId] || 0) >= 1
}
const numeFisierSigur = (n) => String(n || 'fisier').replace(/[^\w.\- ]+/g, '_').slice(0, 80)

async function rezerva(db, uid, n) {
  const ref = db.doc(`rate_email/${uid}_${new Date().toISOString().slice(0, 10)}`)
  return db.runTransaction(async (t) => {
    const cur = (await t.get(ref)).data()?.trimise || 0
    if (cur + n > LIMITA_ZI) return false
    t.set(ref, { uid, trimise: cur + n, ultima: FieldValue.serverTimestamp() }, { merge: true })
    return true
  })
}

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Metodă nepermisă.' })
  let p
  try { p = JSON.parse(event.body || '{}') } catch { return json(400, { error: 'Cerere invalidă.' }) }
  try { init() } catch { return json(500, { error: 'Lipsesc variabilele Firebase din Netlify.' }) }
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return json(500, { error: 'Serverul de e-mail nu este configurat (lipsește RESEND_API_KEY în Netlify).' })

  let caller
  try { caller = await getAuth().verifyIdToken(String(p.idToken || '')) }
  catch { return json(401, { error: 'Sesiune invalidă. Autentifică-te din nou.' }) }
  const db = getFirestore()
  const [prof, cas] = await Promise.all([db.doc(`users/${caller.uid}`).get(), db.doc(`casute/${String(p.casutaId || '').replace(/\//g, '')}`).get()])
  if (!prof.exists || prof.data().activ === false) return json(403, { error: 'Cont inactiv.' })
  if (!cas.exists || cas.data().activ === false) return json(404, { error: 'Adresa nu există sau este dezactivată.' })
  const casuta = { id: cas.id, ...cas.data() }
  const admin = prof.data().rol === 'admin'
  if (!admin && !(casuta.acces || []).includes(caller.uid)) return json(403, { error: 'Nu ai drept pe această adresă.' })

  const to = adrese(p.catre, 10), cc = adrese(p.cc, 10)
  if (!to.length) return json(400, { error: 'Adaugă cel puțin un destinatar valid.' })
  const subiect = curata(p.subiect).slice(0, 200)
  const text = String(p.text || '').slice(0, 100000)
  if (!subiect) return json(400, { error: 'Subiect lipsă.' })
  if (!text.trim()) return json(400, { error: 'Mesajul este gol.' })
  const fisiere = (Array.isArray(p.atasamente) ? p.atasamente : []).slice(0, 8).filter((a) => a && a.base64 && a.nume)
  // Documente alese din Arhivă (după id): se citesc din Storage, după verificarea dreptului
  const docuri = [...new Set((Array.isArray(p.docuri) ? p.docuri : []).map((i) => String(i).replace(/\//g, '')))].slice(0, 5)
  for (const did of docuri) {
    const dd = await db.doc(`documente/${did}`).get()
    if (!dd.exists) return json(404, { error: 'Un document din Arhivă nu mai există.' })
    const d = dd.data()
    if (!(await poateCitiDoc(db, caller.uid, admin, d))) return json(403, { error: `Nu ai drept pe documentul „${curata(d.nume)}”.` })
    const loc = dinUrlFirebase(d.url)
    if (!loc) return json(422, { error: `Documentul „${curata(d.nume)}” nu poate fi atașat (fișier lipsă).` })
    try {
      const { buf, tip } = await citesteFisier(loc.bucket, loc.path, MAX_RAW_DOC)
      const ext = (loc.path.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5)
      const nume = curata(d.nume) || 'document'
      fisiere.push({ nume: ext && !nume.toLowerCase().endsWith('.' + ext) ? `${nume}.${ext}` : nume, tip, base64: buf.toString('base64') })
    } catch (e) { return json(e.cod === 'MARE' ? 413 : 502, { error: e.cod === 'MARE' ? `Documentul „${curata(d.nume)}” depășește 3 MB.` : `Nu am putut citi documentul „${curata(d.nume)}”.` }) }
  }
  if (fisiere.reduce((t, a) => t + String(a.base64).length, 0) > MAX_B64_TOTAL) return json(413, { error: 'Atașamentele depășesc 3 MB în total.' })
  try { if (!(await rezerva(db, caller.uid, to.length + cc.length))) return json(429, { error: `Ai atins plafonul zilnic de ${LIMITA_ZI} destinatari.` }) }
  catch (e) { console.error('rate_email:', e.message); return json(503, { error: 'Nu am putut verifica plafonul de trimitere.' }) }

  // Răspuns la un mesaj: păstrează conversația și antetele de legătură
  let conversatieId = null, reply = null
  if (p.raspundeLa) {
    const r = await db.doc(`mesaje_email/${String(p.raspundeLa).replace(/\//g, '')}`).get()
    if (r.exists && r.data().casutaId === casuta.id) { reply = r.data(); conversatieId = reply.conversatieId }
  }
  // Cartonaș de semnătură: datele persoanei (Administrare) + logo-ul adresei, inline în mesaj
  let semnHtml = '', semnText = '', logoAtas = null
  if (p.semnatura !== false) {
    const semn = { nume: prof.data().nume || prof.data().username || '', ...(prof.data().semnatura || {}) }
    const logo = logoDinDataUrl(casuta.logo)
    semnHtml = semnaturaHtml({ semn, adresa: casuta.adresa, logoSrc: logo ? `cid:${SEMN_CID}` : '' })
    semnText = semnaturaText({ semn, adresa: casuta.adresa })
    if (logo) logoAtas = { filename: `logo.${logo.ext}`, content: logo.base64, content_type: logo.tip, content_id: SEMN_CID }
  }
  const body = {
    from: `${curata(casuta.nume) || 'Rentis'} <${casuta.adresa}>`,
    to, subject: subiect, html: html(text, semnHtml), text: text + semnText,
    reply_to: casuta.adresa,
    attachments: fisiere.map((a) => ({ filename: curata(a.nume).slice(0, 120), content: String(a.base64) })),
  }
  if (cc.length) body.cc = cc
  if (reply?.messageId) body.headers = { 'In-Reply-To': reply.messageId, References: [reply.inReplyTo, reply.messageId].filter(Boolean).join(' ') }
  if (logoAtas) body.attachments.push(logoAtas)
  if (!body.attachments.length) delete body.attachments

  let idResend
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) return json(r.status === 429 ? 429 : 502, { error: d.message || 'Furnizorul de e-mail a refuzat mesajul.' })
    idResend = d.id
  } catch { return json(502, { error: 'Nu am putut contacta furnizorul de e-mail.' }) }

  // Salvarea în istoric: dacă eșuează, mesajul a plecat oricum (se anunță)
  const id = 'out_' + createHash('sha1').update(String(idResend || randomUUID())).digest('hex').slice(0, 24)
  try {
    const atasamente = []
    for (const [i, a] of fisiere.entries()) {
      const st = await salveazaFisier(`mesaje_email/${casuta.id}/${id}/${i}_${numeFisierSigur(a.nume)}`, Buffer.from(String(a.base64), 'base64'), a.tip)
      if (st) atasamente.push({ nume: curata(a.nume), tip: String(a.tip || ''), marime: Buffer.byteLength(String(a.base64), 'base64'), bucket: st.bucket, path: st.path })
    }
    await db.collection('mesaje_email').doc(id).set({ ...JSON.parse(JSON.stringify({
      casutaId: casuta.id, conversatieId: conversatieId || id, directie: 'out',
      de: { nume: casuta.nume || '', adresa: casuta.adresa }, catre: to.map((a) => ({ nume: '', adresa: a })), cc: cc.map((a) => ({ nume: '', adresa: a })),
      subiect, subiectNorm: normSubiect(subiect), contraparte: to[0], text, messageId: '', resendId: idResend || '',
      atasamente, citit: true, semnatura: p.semnatura !== false, trimisDe: caller.email || caller.uid,
    })), data: Timestamp.now() })
  } catch (e) {
    console.error('comunicare-trimite (salvare):', e.message)
    return json(200, { ok: true, avertisment: 'Mesajul a plecat, dar nu a putut fi salvat în istoric.' })
  }
  return json(200, { ok: true, id })
}
