// Stocarea PDF-urilor originale ale facturilor în Firebase Storage (acces doar prin funcții server, URL semnat scurt).
// Folderul `facturi_pdf/` este blocat pentru clienți în storage.rules.
import { getStorage } from 'firebase-admin/storage'

const candidate = (preferat) => [...new Set([
  preferat,
  process.env.FIREBASE_STORAGE_BUCKET,
  process.env.VITE_FIREBASE_STORAGE_BUCKET,
  `${process.env.FIREBASE_PROJECT_ID}.firebasestorage.app`,
  `${process.env.FIREBASE_PROJECT_ID}.appspot.com`,
].filter(Boolean))]

let bucketBun = null // reținut între apeluri în aceeași instanță

// Salvează PDF-ul; întoarce { bucket, path } sau null (factura se salvează oricum, fără PDF)
export async function salveazaPdf(id, pdfBase64) {
  const buf = Buffer.from(pdfBase64, 'base64')
  if (buf.length < 100 || buf.subarray(0, 4).toString() !== '%PDF') return null
  const path = `facturi_pdf/${id}.pdf`
  let ultima = null
  for (const nume of candidate(bucketBun)) {
    try {
      await getStorage().bucket(nume).file(path).save(buf, { contentType: 'application/pdf', resumable: false })
      bucketBun = nume
      return { bucket: nume, path }
    } catch (e) { ultima = e }
  }
  console.error('salveazaPdf:', ultima?.message)
  return null
}

// URL de descărcare valabil 5 minute
export async function urlPdf(bucket, path) {
  const [url] = await getStorage().bucket(bucket).file(path).getSignedUrl({ action: 'read', expires: Date.now() + 5 * 60 * 1000 })
  return url
}

// Fișier oarecare (atașamente ale mesajelor din Comunicare). Folderul `mesaje_email/` este blocat pentru clienți în storage.rules.
export async function salveazaFisier(path, buf, contentType) {
  let ultima = null
  for (const nume of candidate(bucketBun)) {
    try {
      await getStorage().bucket(nume).file(path).save(buf, { contentType: contentType || 'application/octet-stream', resumable: false })
      bucketBun = nume
      return { bucket: nume, path }
    } catch (e) { ultima = e }
  }
  console.error('salveazaFisier:', ultima?.message)
  return null
}

// ── Legătura cu Arhiva de documente ──────────────────────────────────────
// URL de descărcare Firebase → { bucket, path } (doar bucket-urile proiectului; alte adrese sunt refuzate)
export function dinUrlFirebase(url) {
  try {
    const u = new URL(String(url))
    if (u.hostname !== 'firebasestorage.googleapis.com') return null
    const m = /^\/v0\/b\/([^/]+)\/o\/(.+)$/.exec(u.pathname)
    if (!m || !candidate(null).includes(m[1])) return null
    return { bucket: m[1], path: decodeURIComponent(m[2]) }
  } catch { return null }
}

// Citește un fișier din Storage; refuză fișierele peste `maxBytes`
export async function citesteFisier(bucket, path, maxBytes) {
  const f = getStorage().bucket(bucket).file(path)
  const [meta] = await f.getMetadata()
  if (Number(meta.size) > maxBytes) { const e = new Error('prea mare'); e.cod = 'MARE'; throw e }
  const [buf] = await f.download()
  return { buf, tip: meta.contentType || 'application/octet-stream' }
}

// Copiază un fișier în Arhivă și întoarce linkul de descărcare (cu token), ca la încărcările din aplicație
export async function salveazaInArhiva(path, buf, contentType, randomUUID) {
  let ultima = null
  const token = randomUUID()
  for (const nume of candidate(bucketBun)) {
    try {
      await getStorage().bucket(nume).file(path).save(buf, { contentType: contentType || 'application/octet-stream', resumable: false, metadata: { metadata: { firebaseStorageDownloadTokens: token } } })
      bucketBun = nume
      return { bucket: nume, path, url: `https://firebasestorage.googleapis.com/v0/b/${nume}/o/${encodeURIComponent(path)}?alt=media&token=${token}` }
    } catch (e) { ultima = e }
  }
  console.error('salveazaInArhiva:', ultima?.message)
  return null
}

// Tipul real al unui fișier: e-mailurile trimit adesea PDF-uri / poze ca „application/octet-stream”, iar telefonul
// nu le poate afișa (pagină albă). Recunoaștem după conținut, apoi după extensie.
const DUPA_EXT = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic',
  txt: 'text/plain', csv: 'text/csv', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', zip: 'application/zip' }
export function tipFisier(nume, buf, declarat) {
  const d = String(declarat || '').toLowerCase().split(';')[0].trim()
  const generic = !d || d === 'application/octet-stream' || d === 'binary/octet-stream' || d === 'application/x-download' || d === 'application/force-download'
  if (!generic) return d
  const h = buf?.subarray?.(0, 12)
  if (h?.length >= 4) {
    if (h.subarray(0, 4).toString() === '%PDF') return 'application/pdf'
    if (h[0] === 0xFF && h[1] === 0xD8) return 'image/jpeg'
    if (h[0] === 0x89 && h.subarray(1, 4).toString() === 'PNG') return 'image/png'
    if (h.subarray(0, 3).toString() === 'GIF') return 'image/gif'
  }
  const ext = String(nume || '').split('.').pop().toLowerCase()
  return DUPA_EXT[ext] || 'application/octet-stream'
}
