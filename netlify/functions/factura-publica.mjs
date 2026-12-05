// Deschide factura la linkul din cartonaș: fără cont. Verifică tokenul, apoi trimite spre un URL scurt (10 min) către PDF.
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'

const init = () => {
  if (getApps().length) return
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env
  if (!projectId || !clientEmail || !key) throw new Error('config')
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey: key.replace(/\\n/g, '\n') }) })
}
const pagina = (statusCode, titlu, text) => ({
  statusCode, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  body: `<!DOCTYPE html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titlu}</title></head>
<body style="margin:0;background:#F7F5F0;font-family:Arial,Helvetica,sans-serif;color:#1B1B1F"><div style="max-width:480px;margin:12vh auto;padding:0 24px;text-align:center">
<img src="/logo-rentis.png" alt="Rentis" style="width:220px;max-width:70%;margin-bottom:28px"><h1 style="font-size:22px;color:#14213D">${titlu}</h1><p style="color:#6B6B70;line-height:1.5">${text}</p></div></body></html>`,
})

export const handler = async (event) => {
  const t = String(event.queryStringParameters?.t || '')
  if (!/^[a-f0-9]{48}$/.test(t)) return pagina(404, 'Linkul nu este valid', 'Verifică linkul primit sau cere unul nou administratorului.')
  try { init() } catch { return pagina(500, 'Serviciu indisponibil', 'Încearcă din nou în câteva minute.') }
  try {
    const d = await getFirestore().doc(`linkuri_factura/${t}`).get()
    if (!d.exists) return pagina(404, 'Linkul nu este valid', 'Verifică linkul primit sau cere unul nou administratorului.')
    const l = d.data()
    if (l.expira && l.expira < new Date().toISOString()) return pagina(410, 'Linkul a expirat', 'Cere administratorului un link nou către factură.')
    const [url] = await getStorage().bucket(l.bucket).file(l.path).getSignedUrl({ action: 'read', expires: Date.now() + 10 * 60 * 1000 })
    return { statusCode: 302, headers: { Location: url, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }, body: '' }
  } catch (e) { console.error('factura-publica:', e.message); return pagina(502, 'Factura nu poate fi deschisă acum', 'Încearcă din nou în câteva minute.') }
}
