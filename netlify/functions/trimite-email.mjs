// Trimitere email prin Resend, doar pentru utilizatori autentificați în aplicație.
// Variabile de mediu necesare (Netlify → Site configuration → Environment variables):
//   RESEND_API_KEY   cheia API din Resend
//   EMAIL_DOMAIN     domeniul verificat în Resend (ex. kadoexcelsior.ro) — adresele "De la" trebuie să fie pe acest domeniu
//   EMAIL_TEST_MODE  opțional, "1" = permite onboarding@resend.dev (doar pentru teste, trimite doar către adresa ta din Resend)
//
//   Alternativ la Resend (fără domeniu propriu) — trimitere prin SMTP, de ex. Yahoo:
//   SMTP_USER        adresa de email (ex. kado.excelsior@yahoo.com) — devine mereu expeditorul
//   SMTP_PASS        „parola pentru aplicație” generată în contul de email (NU parola contului)
//   SMTP_HOST        opțional, implicit smtp.mail.yahoo.com
//   SMTP_PORT        opțional, implicit 465
//   FIREBASE_API_KEY opțional (se folosește VITE_FIREBASE_API_KEY dacă lipsește)

import nodemailer from 'nodemailer'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'

// Plafon de trimitere pe utilizator și pe zi (destinatari). Se poate schimba din Netlify: EMAIL_LIMITA_ZI
const LIMITA_ZI = Number(process.env.EMAIL_LIMITA_ZI) || 150
const initFirebase = () => {
  if (getApps().length) return
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
  if (!projectId || !clientEmail || !key) throw new Error('config')
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey: key.replace(/\\n/g, '\n') }) })
}
// Rezervă `n` trimiteri din plafonul zilnic; false dacă s-ar depăși
async function rezerva(uid, n) {
  const db = getFirestore()
  const ref = db.doc(`rate_email/${uid}_${new Date().toISOString().slice(0, 10)}`)
  return db.runTransaction(async (t) => {
    const cur = (await t.get(ref)).data()?.trimise || 0
    if (cur + n > LIMITA_ZI) return false
    t.set(ref, { uid, trimise: cur + n, ultima: FieldValue.serverTimestamp() }, { merge: true })
    return true
  })
}

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/
const curata = s => String(s || '').replace(/[\r\n<>"]/g, ' ').trim()

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Metodă nepermisă.' })

  let p
  try { p = JSON.parse(event.body || '{}') } catch { return json(400, { error: 'Cerere invalidă.' }) }

  // 1) Verifică utilizatorul: token Firebase valid + cont activ + rol cu acces (admin sau persoană cu acces pe imobile)
  let uid
  try {
    initFirebase()
    const dec = await getAuth().verifyIdToken(String(p.idToken || ''))
    uid = dec.uid
    const db = getFirestore()
    const [prof, acc] = await Promise.all([db.doc(`users/${uid}`).get(), db.doc(`acces/${uid}`).get()])
    if (!prof.exists || prof.data().activ === false) return json(403, { error: 'Cont inactiv.' })
    if (prof.data().rol !== 'admin' && !acc.exists) return json(403, { error: 'Nu ai drept de trimitere e-mail.' })
  } catch (e) {
    if (e?.message === 'config') return json(500, { error: 'Lipsesc variabilele Firebase din Netlify.' })
    return json(401, { error: 'Sesiune invalidă. Autentifică-te din nou.' })
  }

  const smtpUser = (process.env.SMTP_USER || '').trim().toLowerCase()
  const smtpPass = process.env.SMTP_PASS || ''
  const smtp = !!(smtpUser && smtpPass)
  const apiKey = process.env.RESEND_API_KEY
  const domeniu = (process.env.EMAIL_DOMAIN || '').toLowerCase()
  const test = process.env.EMAIL_TEST_MODE === '1'

  if (p.actiune === 'status') {
    if (smtp) return json(200, { ok: true, cheie: true, provider: 'smtp', adresa: smtpUser, domeniu: null, test: false })
    return json(200, { ok: true, cheie: !!apiKey, provider: 'resend', domeniu: domeniu || null, test })
  }

  if (!smtp && !apiKey) return json(500, { error: 'Serverul de email nu este configurat (lipsește RESEND_API_KEY).' })

  // 2) Validări
  // Cu SMTP expeditorul este întotdeauna contul configurat (furnizorii de email nu permit altă adresă)
  const fromEmail = smtp ? smtpUser : curata(p.fromEmail).toLowerCase()
  if (!EMAIL_RE.test(fromEmail)) return json(400, { error: 'Adresa expeditorului este invalidă.' })
  if (!smtp) {
    const fromDomain = fromEmail.split('@')[1]
    const permis = (domeniu && fromDomain === domeniu) || (test && fromEmail === 'onboarding@resend.dev')
    if (!permis) return json(400, { error: `Adresa expeditorului trebuie să fie pe domeniul configurat (${domeniu || 'neconfigurat'}).` })
  }

  const to = (Array.isArray(p.to) ? p.to : []).map(curata).filter(a => EMAIL_RE.test(a))
  if (!to.length || to.length > 5) return json(400, { error: 'Destinatari invalizi (1–5 adrese).' })
  try {
    if (!(await rezerva(uid, to.length))) return json(429, { error: `Ai atins plafonul zilnic de ${LIMITA_ZI} destinatari. Încearcă mâine sau cere administratorului să-l mărească.` })
  } catch (e) { console.error('rate_email:', e.message); return json(503, { error: 'Nu am putut verifica plafonul de trimitere.' }) }
  const subject = curata(p.subject).slice(0, 200)
  if (!subject) return json(400, { error: 'Subiect lipsă.' })
  const html = String(p.html || '')
  if (!html || html.length > 200000) return json(400, { error: 'Conținut lipsă sau prea mare.' })

  const body = {
    from: `${curata(p.fromName) || fromEmail} <${fromEmail}>`,
    to, subject, html,
    text: String(p.text || '').slice(0, 200000) || undefined,
  }
  const reply = curata(p.replyTo)
  if (reply && EMAIL_RE.test(reply)) body.reply_to = reply

  // 3) Trimite
  if (smtp) {
    try {
      const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.mail.yahoo.com', port: Number(process.env.SMTP_PORT) || 465,
        secure: (Number(process.env.SMTP_PORT) || 465) === 465, auth: { user: smtpUser, pass: smtpPass },
      })
      const info = await transport.sendMail({
        from: { name: curata(p.fromName) || fromEmail, address: fromEmail }, to, subject, html, text: body.text, replyTo: body.reply_to,
      })
      return json(200, { ok: true, id: info.messageId })
    } catch (e) {
      const msg = String(e?.message || '')
      if (/auth|535|credential|password/i.test(msg)) return json(502, { error: 'Contul de email a refuzat autentificarea. Verifică SMTP_USER și parola pentru aplicație din Netlify.' })
      return json(502, { error: 'Nu s-a putut trimite prin SMTP.' })
    }
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) return json(r.status === 429 ? 429 : 502, { error: d.message || 'Furnizorul de email a refuzat mesajul.' })
    return json(200, { ok: true, id: d.id })
  } catch { return json(502, { error: 'Nu am putut contacta furnizorul de email.' }) }
}
