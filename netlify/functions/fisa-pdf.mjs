// Generează PDF-ul unic al „Fișei lunii” (calcul + copiile facturilor). Cere nivel 2 pe imobil (sau administrator).
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { construiestePdf } from './lib/fisa-pdf.mjs'

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const init = () => {
  if (getApps().length) return
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
  if (!projectId || !clientEmail || !key) throw new Error('config')
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey: key.replace(/\\n/g, '\n') }) })
}
const LUNI = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie']
const numeLuna = (l) => { const [a, m] = String(l || '').split('-'); return LUNI[Number(m) - 1] ? `${LUNI[Number(m) - 1]} ${a}` : String(l || '') }
const MAX_BYTES = 4_200_000 // răspunsul funcției e limitat la ~6 MB (base64)

const descarca = async (bucket, path) => {
  const [buf] = await getStorage().bucket(bucket).file(path).download()
  return new Uint8Array(buf)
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
  const fisaId = String(p.fisaId || '').replace(/\//g, '')
  const [prof, acc, fisaSnap] = await Promise.all([db.doc(`users/${caller.uid}`).get(), db.doc(`acces/${caller.uid}`).get(), db.doc(`fise_luna/${fisaId}`).get()])
  if (!prof.exists || prof.data().activ === false) return json(403, { error: 'Cont inactiv.' })
  if (!fisaSnap.exists) return json(404, { error: 'Fișa nu e salvată. Salveaz-o și încearcă din nou.' })
  const fisa = fisaSnap.data()
  const admin = prof.data().rol === 'admin'
  const nivel = acc.exists ? Number((acc.data().imobile || {})[fisa.imobilId]) || 0 : 0
  if (!admin && nivel < 2) return json(403, { error: 'Nu ai drept de operare pe acest imobil.' })

  try {
    const [spatiu, imobil] = await Promise.all([db.doc(`spatii/${fisa.spatiuId}`).get(), db.doc(`imobile/${fisa.imobilId}`).get()])
    const avertismente = []
    const pdfuri = []
    const randuri = []
    for (const r of fisa.randuri || []) {
      const cpV = Number(String(r.cpVechi ?? '').replace(',', '.')), cpN = Number(String(r.cpNou ?? '').replace(',', '.'))
      const cp = r.cpNou != null && r.cpNou !== '' && r.cpVechi != null && r.cpVechi !== '' && Number.isFinite(cpV) && Number.isFinite(cpN) && cpN >= cpV ? Math.round((cpN - cpV) * 1000) / 1000 : null
      randuri.push({ denumire: r.denumire, furnizor: r.furnizor, perioada: r.perioada, consum: cp != null ? cp : r.consum, unitate: r.unitate, suma: Number(r.suma) || 0 })
      try {
        if (r.tip === 'factura' && r.facturaId) {
          const f = await db.doc(`facturi/${String(r.facturaId).replace(/\//g, '')}`).get()
          if (!f.exists || f.data().imobilId !== fisa.imobilId) { avertismente.push(`${r.denumire}: factura nu aparține acestui imobil`); continue }
          if (!f.data().pdfPath) { avertismente.push(`${r.denumire}: factura nu are PDF salvat`); continue }
          pdfuri.push(await descarca(f.data().pdfBucket, f.data().pdfPath))
        } else if (r.pdfPath && r.pdfBucket) {
          if (!String(r.pdfPath).startsWith(`fise_pdf/${fisaId}/`)) { avertismente.push(`${r.denumire}: cale PDF invalidă`); continue }
          pdfuri.push(await descarca(r.pdfBucket, r.pdfPath))
        }
      } catch (e) { avertismente.push(`${r.denumire}: PDF-ul nu a putut fi citit`) }
    }
    const total = randuri.reduce((s, r) => s + r.suma, 0)
    const { bytes, avertismente: av2 } = await construiestePdf({
      titlu: `Utilități – ${spatiu.exists ? spatiu.data().denumire : 'spațiu'}`,
      subtitlu: `${numeLuna(fisa.luna)}${imobil.exists ? ' · ' + imobil.data().nume : ''}${fisa.chiriasNume ? ' · Chiriaș: ' + fisa.chiriasNume : ''}`,
      randuri, total, termen: fisa.termen || null, observatii: fisa.observatii || '',
    }, pdfuri)
    if (bytes.length > MAX_BYTES) return json(413, { error: 'PDF-ul final e prea mare (peste 4 MB). Scoate o factură sau folosește PDF-uri mai mici.' })
    return {
      statusCode: 200,
      isBase64Encoded: true,
      headers: { 'Content-Type': 'application/pdf', 'X-Avertismente': encodeURIComponent([...avertismente, ...av2].join(' | ')), 'Cache-Control': 'no-store' },
      body: Buffer.from(bytes).toString('base64'),
    }
  } catch (e) { console.error('fisa-pdf:', e.message); return json(500, { error: 'Nu am putut genera PDF-ul.' }) }
}
