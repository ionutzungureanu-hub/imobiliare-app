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
