// Primește un e-mail brut (de la Email Worker-ul Cloudflare al adresei utilitati@rentis.ro), îl citește
// și trimite facturile către aceeași procesare ca importul din Gmail (facturi-coada → facturi-primeste-background).
// Reguli identice cu scriptul Gmail: expeditori + redirecționări din Setări import, subiecte ignorate,
// PDF atașat SAU „factur” în subiect (Digi/E.ON trimit doar text).
// Autentificare: header x-rentis-secret (același FACTURI_SECRET). Variabile Netlify: FACTURI_SECRET, FIREBASE_*.
import { timingSafeEqual, createHash } from 'node:crypto'
import PostalMime from 'postal-mime'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore'
import { salveazaFisier } from './lib/stocare-facturi.mjs'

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

const initDb = () => {
  if (!getApps().length) {
    const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
    if (!projectId || !clientEmail || !key) throw new Error('Lipsesc variabilele Firebase.')
    initializeApp({ credential: cert({ projectId, clientEmail, privateKey: String(key).replace(/\\n/g, '\n') }) })
  }
  return getFirestore()
}

async function eroareInRentis(meta, mesaj) { // vizibilă adminului în „Facturi utilități → erori”
  try {
    await initDb().collection('facturi_erori').add(JSON.parse(JSON.stringify({ ...meta, eroare: String(mesaj).slice(0, 500), la: FieldValue.serverTimestamp() })))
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


// ── Comunicare: mesaje primite pe adresele din „Adrese e-mail” (colecția casute) ──────────────
// Butoanele și linkurile din HTML („Apasă aici”) își păstrează adresa în text: „Apasă aici (https://…)”
const linkuriInText = (html) => html.replace(/<a\s[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, eticheta) => {
  const url = href.replace(/&amp;/g, '&').trim()
  const et = eticheta.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim()
  if (!/^https?:\/\//i.test(url)) return et ? ` ${et} ` : ' '
  return et && !et.includes(url) ? ` ${et} (${url}) ` : ` ${url} `
})
const textLiber = (email) => {
  let t = email.text || ''
  if (!t.trim() && email.html) {
    t = linkuriInText(email.html).replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n')
  }
  return t.replace(/\r/g, '').trim().slice(0, 50000)
}
const normSubiect = (s) => String(s || '').replace(/^\s*((re|fw|fwd|răspuns|raspuns)\s*:\s*)+/i, '').trim().toLowerCase().slice(0, 200)
const numeFisierSigur = (n) => String(n || 'fisier').replace(/[^\w.\- ]+/g, '_').slice(0, 80)
const pers = (a) => ({ nume: String(a?.name || '').slice(0, 120), adresa: String(a?.address || '').toLowerCase() })

async function primesteInCasuta(db, casuta, email, raw) {
  const messageId = String(email.messageId || '').trim()
  const id = 'in_' + createHash('sha1').update(messageId || raw).digest('hex').slice(0, 24)
  const ref = db.collection('mesaje_email').doc(id)
  if ((await ref.get()).exists) return { duplicat: true, id }
  const subiect = String(email.subject || '(fără subiect)').slice(0, 300)
  const de = pers(email.from)
  const subiectNorm = normSubiect(subiect)
  // Conversația: după antetele In-Reply-To / References, altfel după subiect + aceeași persoană
  const legaturi = [email.inReplyTo, ...String(email.references || '').split(/\s+/)].map((x) => String(x || '').trim()).filter(Boolean).slice(0, 10)
  let conversatieId = null
  if (legaturi.length) {
    const g = await db.collection('mesaje_email').where('casutaId', '==', casuta.id).where('messageId', 'in', legaturi).limit(1).get()
    if (!g.empty) conversatieId = g.docs[0].data().conversatieId
  }
  if (!conversatieId && subiectNorm && de.adresa) {
    const g = await db.collection('mesaje_email').where('casutaId', '==', casuta.id).where('subiectNorm', '==', subiectNorm).where('contraparte', '==', de.adresa).limit(1).get()
    if (!g.empty) conversatieId = g.docs[0].data().conversatieId
  }
  const atasamente = []
  for (const [i, a] of (email.attachments || []).slice(0, 10).entries()) {
    if (!a.content || a.content.byteLength > MAX_RAW) continue
    const nume = a.filename || (a.mimeType === 'message/rfc822' ? 'mesaj.eml' : `atasament-${i + 1}`)
    const st = await salveazaFisier(`mesaje_email/${casuta.id}/${id}/${i}_${numeFisierSigur(nume)}`, Buffer.from(a.content), a.mimeType)
    if (st) atasamente.push({ nume, tip: a.mimeType || '', marime: a.content.byteLength, bucket: st.bucket, path: st.path, inline: a.disposition === 'inline' })
  }
  let data = Timestamp.now()
  try { if (email.date && !isNaN(new Date(email.date))) data = Timestamp.fromDate(new Date(email.date)) } catch {}
  // Timestamp / serverTimestamp se adaugă DUPĂ curățarea JSON (altfel s-ar salva ca simple obiecte, nu ca date)
  await ref.create({
    ...JSON.parse(JSON.stringify({
      casutaId: casuta.id, conversatieId: conversatieId || id, directie: 'in', de,
      catre: (email.to || []).map(pers), cc: (email.cc || []).map(pers),
      subiect, subiectNorm, contraparte: de.adresa, text: textLiber(email), messageId, inReplyTo: String(email.inReplyTo || ''),
      atasamente, citit: false,
    })),
    data, primitLa: FieldValue.serverTimestamp(),
  })
  return { ok: true, id }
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

  let idComunicare = null
  const marcheazaFactura = async () => { // eticheta „Factură preluată” pe mesajul din Comunicare
    if (idComunicare) try { await initDb().doc(`mesaje_email/${idComunicare}`).update({ facturaPreluata: true }) } catch (e) { console.error('email-primeste (eticheta):', e.message) }
  }

  try {
    // Adresă de comunicare? (office@ etc.) → mesajul merge în Comunicare, nu în facturi
    const catre = String(h['x-rentis-to'] || '').toLowerCase().trim()
    if (catre) {
      let casuta = null
      try {
        const g = await initDb().collection('casute').where('adresa', '==', catre).limit(1).get()
        if (!g.empty && g.docs[0].data().activ !== false) casuta = { id: g.docs[0].id, ...g.docs[0].data() }
      } catch (e) { console.error('email-primeste (casute):', e.message) }
      if (casuta && catre !== CONT) {
        const r = await primesteInCasuta(initDb(), casuta, email, raw)
        return json(200, { ...r, casuta: casuta.id })
      }
      // utilitati@ este și adresă de Comunicare (dacă a fost adăugată în Administrare): mesajul se păstrează acolo,
      // iar fluxul facturilor continuă neschimbat. O eroare la salvarea în Comunicare nu oprește facturile.
      if (casuta) {
        try { idComunicare = (await primesteInCasuta(initDb(), casuta, email, raw)).id } catch (e) { console.error('email-primeste (utilitati in comunicare):', e.message) }
      }
    }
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
      await marcheazaFactura()
      return json(202, { ok: true, pdf: bune.length, prea_mari: pdfuri.length - bune.length })
    }
    if (corp.length < 40) return json(200, { ignorat: 'text prea scurt' })
    await trimite({ text: `Subiect: ${subiect}\nData mesaj: ${email.date || ''}\n\n${corp}`, subiect, gmailMessageId: id, contGmail: CONT })
    await marcheazaFactura()
    return json(202, { ok: true, text: true })
  } catch (e) {
    console.error('email-primeste:', e.message)
    await eroareInRentis({ ...meta, atasament: 'email' }, e.message)
    return json(500, { error: e.message })
  }
}
