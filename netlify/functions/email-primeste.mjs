// Primește un e-mail brut (de la Email Worker-ul Cloudflare al adresei utilitati@rentis.ro), îl citește
// și trimite facturile către aceeași procesare ca importul din Gmail (facturi-coada → facturi-primeste-background).
// Reguli identice cu scriptul Gmail: expeditori + redirecționări din Setări import, subiecte ignorate,
// PDF atașat SAU „factur” în subiect (Digi/E.ON trimit doar text).
// Autentificare: header x-rentis-secret (același FACTURI_SECRET). Variabile Netlify: FACTURI_SECRET, FIREBASE_*.
import { timingSafeEqual, createHash } from 'node:crypto'
import PostalMime from 'postal-mime'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'

const MAX_RAW = 4_700_000
const MAX_PDF = 3_500_000
const CONT = 'utilitati@rentis.ro'

const egal = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''))
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y)
}
const json = (statusCode, o) => ({ statusCode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) })
const baza = () => process.env.URL || process.env.DEPLOY_URL
const antet = () => ({ 'content-type': 'application/json', 'x-rentis-secret': process.env.FACTURI_SECRET })

async function eroareInRentis(meta, mesaj) { // vizibilă adminului în „Facturi utilități → erori”
  try {
    if (!getApps().length) {
      const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
      initializeApp({ credential: cert({ projectId, clientEmail, privateKey: String(key || '').replace(/\\n/g, '\n') }) })
    }
    await getFirestore().collection('facturi_erori').add(JSON.parse(JSON.stringify({ ...meta, eroare: String(mesaj).slice(0, 500), la: FieldValue.serverTimestamp() })))
  } catch (e) { console.error('email-primeste (eroare nescrisă):', e.message) }
}

async function setari() {
  const r = await fetch(`${baza()}/.netlify/functions/facturi-config`, { headers: { 'x-rentis-secret': process.env.FACTURI_SECRET } })
  if (!r.ok) throw new Error('Setările importului nu pot fi citite: HTTP ' + r.status)
  return r.json()
}

const textMesaj = (email) => {
  let t = email.text || ''
  if (!t.trim() && email.html) {
    t = email.html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n')
  }
  return t.replace(/https?:\/\/\S+/g, '').trim().slice(0, 20000)
}
const dinExpeditor = (adresa, domenii) => {
  const a = String(adresa || '').toLowerCase()
  return !!a && domenii.some((d) => a === d || a.endsWith('@' + d) || a.endsWith('.' + d))
}

export const handler = async (event) => {
  const h = event.headers || {}
  if (event.httpMethod !== 'POST' || !egal(h['x-rentis-secret'], process.env.FACTURI_SECRET)) return json(401, { error: 'neautorizat' })
  if (!baza()) return json(500, { error: 'Lipsește URL-ul site-ului în mediul Netlify.' })
  const raw = Buffer.from(event.body || '', event.isBase64Encoded ? 'base64' : 'utf8')
  if (!raw.length) return json(400, { error: 'mesaj gol' })
  if (raw.length > MAX_RAW) return json(413, { error: 'mesaj prea mare' })

  let email
  try { email = await PostalMime.parse(raw) } catch (e) { return json(400, { error: 'MIME invalid: ' + e.message }) }
  const subiect = String(email.subject || '').trim()
  const de = [email.from?.address, h['x-rentis-from']].filter(Boolean)
  const id = 'em_' + createHash('sha1').update(String(email.messageId || raw)).digest('hex').slice(0, 24)
  const meta = { gmailMessageId: id, contGmail: CONT, sursa: 'email-direct' }

  try {
    const cfg = await setari()
    const subLow = subiect.toLowerCase()
    if ((cfg.subiecteIgnorate || []).some((x) => subLow.includes(String(x).toLowerCase()))) return json(200, { ignorat: 'subiect' })

    const pdfuri = (email.attachments || []).filter((a) => a.content && (a.mimeType === 'application/pdf' || /\.pdf$/i.test(a.filename || '')))
    const arataFactura = pdfuri.length > 0 || /factur/i.test(subiect)
    if (!arataFactura) return json(200, { ignorat: 'nu pare factură' })

    const domenii = [...(cfg.expeditori || []), ...(cfg.redirectionari || [])].map((d) => String(d).toLowerCase())
    if (!de.some((a) => dinExpeditor(a, domenii))) {
      await eroareInRentis({ ...meta, atasament: 'expeditor' }, `Expeditor necunoscut: ${de.join(' / ') || '?'} · subiect: ${subiect.slice(0, 120)}. Adaugă-l la Setări import sau la domeniile furnizorului.`)
      return json(200, { ignorat: 'expeditor', de })
    }

    const corp = textMesaj(email)
    const trimite = async (payload) => {
      const r = await fetch(`${baza()}/.netlify/functions/facturi-coada`, { method: 'POST', headers: antet(), body: JSON.stringify(payload) })
      if (r.status !== 202 && r.status !== 200) throw new Error('facturi-coada: HTTP ' + r.status)
    }

    if (pdfuri.length) {
      const bune = pdfuri.filter((a) => a.content.byteLength <= MAX_PDF)
      await Promise.all(bune.map((a) => trimite({
        pdfBase64: Buffer.from(a.content).toString('base64'),
        numeFisier: a.filename || 'factura.pdf',
        gmailMessageId: id,
        contGmail: CONT,
        contextEmail: subiect + '\n' + corp.slice(0, 200),
      })))
      return json(202, { ok: true, pdf: bune.length, prea_mari: pdfuri.length - bune.length })
    }
    if (corp.length < 40) return json(200, { ignorat: 'text prea scurt' })
    await trimite({ text: `Subiect: ${subiect}\nData mesaj: ${email.date || ''}\n\n${corp}`, subiect, gmailMessageId: id, contGmail: CONT })
    return json(202, { ok: true, text: true })
  } catch (e) {
    console.error('email-primeste:', e.message)
    await eroareInRentis({ ...meta, atasament: 'email' }, e.message)
    return json(500, { error: e.message })
  }
}
